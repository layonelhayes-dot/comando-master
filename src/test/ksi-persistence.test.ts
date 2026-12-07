import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  user: { id: "ksi-test-user", user_metadata: {} as Record<string, unknown> },
  getUser: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock("../lib/ksi-core/native", () => ({
  getKsiLocalValue: vi.fn(async (key: string) => ({ value: mocks.storage.get(key) ?? null })),
  setKsiLocalValue: vi.fn(async (key: string, value: string) => { mocks.storage.set(key, value); }),
}));

vi.mock("../integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: mocks.getUser,
      updateUser: mocks.updateUser,
    },
  },
}));

describe("KSI snapshot persistence and offline outbox", () => {
  beforeEach(() => {
    mocks.storage.clear();
    mocks.user.user_metadata = {};
    mocks.getUser.mockResolvedValue({ data: { user: mocks.user }, error: null });
    mocks.updateUser.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
      mocks.user.user_metadata = { ...mocks.user.user_metadata, ...data };
      return { data: { user: mocks.user }, error: null };
    });
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  async function loadPersistence() {
    vi.resetModules();
    return import("../lib/ksi-persistence");
  }

  const snapshot = {
    mode: "Criar" as const,
    project: "layonelhayes-dot/comando-master",
    chatVisible: true,
    messages: [{ role: "user" as const, text: "Criar um catálogo" }],
    pendingRequest: "Criar catálogo de produtos",
    projectSessions: {},
  };

  it("merges an offline local chat tail onto the remote history without duplicates", async () => {
    const persistence = await loadPersistence();
    const remote = [
      { role: "user" as const, text: "Pedido inicial" },
      { role: "assistant" as const, text: "Primeira resposta", agent: "STINGER" },
      { role: "user" as const, text: "Pedido offline" },
    ];
    const local = [
      { role: "user" as const, text: "Pedido offline" },
      { role: "assistant" as const, text: "Resposta offline", agent: "STINGER" },
    ];
    expect(persistence.mergeKsiProjectChatHistory(remote, local)).toEqual([
      ...remote,
      local[1],
    ]);
  });

  it("preserves a divergent local transcript with an explicit synchronization conflict marker", async () => {
    const persistence = await loadPersistence();
    const remote = [
      { role: "user" as const, text: "Início comum" },
      { role: "assistant" as const, text: "Continuação remota", agent: "STINGER" },
    ];
    const local = [
      { role: "user" as const, text: "Início comum" },
      { role: "assistant" as const, text: "Continuação offline", agent: "STINGER" },
    ];
    expect(persistence.mergeKsiProjectChatHistory(remote, local)).toEqual([
      ...remote,
      {
        role: "assistant",
        agent: "KSI — CONFLITO DE SINCRONIZAÇÃO",
        text: "O histórico local e o remoto divergiram e não possuem uma sequência comum comprovável. A cópia local foi preservada abaixo para evitar perda de mensagens.",
      },
      local[1],
    ]);
  });

  it("prefers the longer transcript when an older offline snapshot is fully contained in it", async () => {
    const persistence = await loadPersistence();
    const remote = [
      { role: "user" as const, text: "Pedido inicial" },
      { role: "assistant" as const, text: "Resposta", agent: "STINGER" },
      { role: "user" as const, text: "Mensagem remota recente" },
    ];
    const local = remote.slice(0, 2);
    expect(persistence.mergeKsiProjectChatHistory(remote, local)).toEqual(remote);
  });

  it("migrates version-one snapshots without inventing other project histories", async () => {
    const persistence = await loadPersistence();
    const legacy = {
      version: 1,
      updatedAt: new Date().toISOString(),
      mode: "Criar",
      project: "layonelhayes-dot/comando-master",
      chatVisible: true,
      messages: [{ role: "user", text: "Histórico antigo" }],
      pendingRequest: "",
    };
    mocks.storage.set("snapshot.v1", JSON.stringify(legacy));
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const loaded = await persistence.loadKsiSnapshot();
    expect(loaded?.version).toBe(2);
    expect(loaded?.messages[0]?.text).toBe("Histórico antigo");
    expect(loaded?.projectSessions).toEqual({});
  });

  it("persists locally and syncs the newest snapshot to the authenticated cloud profile", async () => {
    const persistence = await loadPersistence();
    await persistence.saveKsiSnapshot(snapshot);
    expect(JSON.parse(mocks.storage.get("snapshot.v1") ?? "null")).toMatchObject({
      version: 2,
      project: snapshot.project,
      pendingRequest: snapshot.pendingRequest,
    });
    expect(mocks.updateUser).toHaveBeenCalledTimes(1);
    expect(mocks.user.user_metadata.ksi_snapshot).toMatchObject({ project: snapshot.project });
    await expect(persistence.getKsiPendingSyncCount()).resolves.toBe(0);
  });

  it("round-trips independent histories, drafts and attachment names for other projects", async () => {
    const persistence = await loadPersistence();
    const otherProject = "layonelhayes-dot/molde-master";
    const isolated = {
      ...snapshot,
      projectSessions: {
        [otherProject]: {
          messages: [{ role: "user" as const, text: "Contexto exclusivo do molde" }],
          pendingRequest: "Não misturar com o KSI",
          attachments: ["schema.sql"],
        },
      },
    };
    await persistence.saveKsiSnapshot(isolated);
    const loaded = await persistence.loadKsiSnapshot();
    expect(loaded?.projectSessions[otherProject]).toMatchObject({
      messages: [{ role: "user", text: "Contexto exclusivo do molde" }],
      pendingRequest: "Não misturar com o KSI",
      attachments: ["schema.sql"],
    });
    expect(loaded?.messages).toEqual(snapshot.messages);
  });

  it("persists a pending provider setup task across app restarts and project sessions", async () => {
    const persistence = await loadPersistence();
    const withSetup = {
      ...snapshot,
      pendingSetupRequest: "Pesquise os preços atuais",
      projectSessions: {
        "layonelhayes-dot/molde-master": {
          messages: [{ role: "user" as const, text: "Contexto do outro projeto" }],
          pendingRequest: "",
          attachments: [],
          pendingSetupRequest: "Continue a tarefa do molde",
        },
      },
    };
    await persistence.saveKsiSnapshot(withSetup);
    const loaded = await persistence.loadKsiSnapshot();
    expect(loaded?.pendingSetupRequest).toBe("Pesquise os preços atuais");
    expect(loaded?.projectSessions["layonelhayes-dot/molde-master"]?.pendingSetupRequest).toBe("Continue a tarefa do molde");
  });

  it("keeps an offline snapshot queued and flushes it after connectivity returns", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    const persistence = await loadPersistence();
    await persistence.saveKsiSnapshot(snapshot);
    expect(mocks.updateUser).not.toHaveBeenCalled();
    await expect(persistence.getKsiPendingSyncCount()).resolves.toBe(1);

    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    await expect(persistence.flushKsiOutbox()).resolves.toBe(true);
    expect(mocks.updateUser).toHaveBeenCalledTimes(1);
    await expect(persistence.getKsiPendingSyncCount()).resolves.toBe(0);
  });

  it("preserves and uploads a newer snapshot saved during an in-flight cloud write", async () => {
    let releaseFirst!: () => void;
    const firstWrite = new Promise<void>(resolve => { releaseFirst = resolve; });
    mocks.updateUser.mockImplementationOnce(async ({ data }: { data: Record<string, unknown> }) => {
      await firstWrite;
      mocks.user.user_metadata = { ...mocks.user.user_metadata, ...data };
      return { data: { user: mocks.user }, error: null };
    });
    const persistence = await loadPersistence();
    const first = persistence.saveKsiSnapshot(snapshot);
    await vi.waitFor(() => expect(mocks.updateUser).toHaveBeenCalledTimes(1));
    const newer = { ...snapshot, pendingRequest: "Salvar uma segunda versão" };
    const second = persistence.saveKsiSnapshot(newer);
    await vi.waitFor(() => {
      const queued = JSON.parse(mocks.storage.get("outbox.v1") ?? "[]");
      expect(queued[0]?.snapshot.pendingRequest).toBe(newer.pendingRequest);
    });
    releaseFirst();
    await Promise.all([first, second]);
    expect(mocks.user.user_metadata.ksi_snapshot).toMatchObject({ pendingRequest: newer.pendingRequest });
    await expect(persistence.getKsiPendingSyncCount()).resolves.toBe(0);
    expect(mocks.updateUser.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("does not overwrite cloud data when the user session is unavailable", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const persistence = await loadPersistence();
    await persistence.saveKsiSnapshot(snapshot);
    expect(mocks.updateUser).not.toHaveBeenCalled();
    await expect(persistence.getKsiPendingSyncCount()).resolves.toBe(1);
  });

  it("does not let an older offline device overwrite a newer cloud snapshot", async () => {
    const futureCloud = {
      version: 2,
      updatedAt: new Date(Date.now() + 60_000).toISOString(),
      mode: "Analisar",
      project: "layonelhayes-dot/molde-master",
      chatVisible: true,
      messages: [{ role: "assistant", text: "Sessão mais recente no outro dispositivo" }],
      pendingRequest: "",
      projectSessions: {},
    };
    mocks.user.user_metadata = { ksi_snapshot: futureCloud };
    const persistence = await loadPersistence();
    await persistence.saveKsiSnapshot(snapshot);
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(JSON.parse(mocks.storage.get("snapshot.v1") ?? "null")).toMatchObject({
      project: futureCloud.project,
      messages: futureCloud.messages,
    });
    await expect(persistence.getKsiPendingSyncCount()).resolves.toBe(0);
  });

  it("rejects snapshots that exceed the expanded one-megabyte storage safety limit", async () => {
    const persistence = await loadPersistence();
    const projectSessions = Object.fromEntries(Array.from({ length: 50 }, (_, projectIndex) => [
      `owner/project-${projectIndex}`,
      {
        messages: Array.from({ length: 60 }, () => ({ role: "user" as const, text: "x".repeat(8000) })),
        pendingRequest: "",
        attachments: [],
      },
    ]));
    await expect(persistence.saveKsiSnapshot({
      ...snapshot,
      projectSessions,
    })).rejects.toThrow("1 MB");
  });
});
