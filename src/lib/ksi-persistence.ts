import { getKsiLocalValue, setKsiLocalValue } from "@/lib/ksi-core/native";
import { supabase } from "@/integrations/supabase/client";

export type KsiMessage = { role: "user" | "assistant"; text: string; agent?: string };
export type KsiProjectSession = { messages: KsiMessage[]; pendingRequest: string; attachments: string[]; pendingSetupRequest?: string };
export type KsiSnapshot = { version: 2; updatedAt: string; mode: "Criar" | "Conversar" | "Analisar" | "DIABLO"; project: string; chatVisible: boolean; messages: KsiMessage[]; pendingRequest: string; projectSessions: Record<string, KsiProjectSession>; pendingSetupRequest?: string };

const STORAGE_KEY = "snapshot.v1";
const OUTBOX_KEY = "outbox.v1";
const MAX_OUTBOX_ITEMS = 20;
let syncInFlight: Promise<boolean> | null = null;
let syncRequestedWhileBusy = false;
let outboxMutation: Promise<void> = Promise.resolve();
let syncListenersInstalled = false;
const MAX_MESSAGES = 60;
const MAX_HISTORY_PROJECTS = 50;
const MAX_HISTORY_MESSAGES = 60;
const MAX_HISTORY_MESSAGE_LENGTH = 8_000;

function installKsiSyncListeners(): void {
  if (syncListenersInstalled || typeof window === "undefined") return;
  syncListenersInstalled = true;
  // A failed offline sync is retried when connectivity returns or the app
  // becomes visible again; no polling loop and no duplicate listeners.
  window.addEventListener("online", () => { void flushKsiOutbox(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void flushKsiOutbox();
  });
}
const MAX_MESSAGE_LENGTH = 8_000;
const MAX_SNAPSHOT_BYTES = 1_000_000;

function normalizeMessages(value: unknown, maxMessages: number, maxLength: number): KsiMessage[] {
  if (!Array.isArray(value)) return [];
  return value.slice(-maxMessages).filter((item): item is KsiMessage =>
    !!item && typeof item === "object" &&
    ((item as KsiMessage).role === "user" || (item as KsiMessage).role === "assistant") &&
    typeof (item as KsiMessage).text === "string",
  ).map(item => ({
    role: item.role,
    text: item.text.slice(0, maxLength),
    ...(typeof item.agent === "string" ? { agent: item.agent.slice(0, 100) } : {}),
  }));
}

function normalizeSnapshot(value: unknown): KsiSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if ((raw.version !== 1 && raw.version !== 2) || typeof raw.updatedAt !== "string" ||
      !Number.isFinite(Date.parse(raw.updatedAt))) return null;
  const mode = raw.mode === "Conversar" || raw.mode === "Analisar" || raw.mode === "DIABLO" ? raw.mode : "Criar";
  const project = typeof raw.project === "string" ? raw.project.slice(0, 205) : "layonelhayes-dot/comando-master";
  const messages = normalizeMessages(raw.messages, MAX_MESSAGES, MAX_MESSAGE_LENGTH);
  const projectSessions: Record<string, KsiProjectSession> = {};
  if (raw.projectSessions && typeof raw.projectSessions === "object" && !Array.isArray(raw.projectSessions)) {
    const entries = Object.entries(raw.projectSessions as Record<string, unknown>)
      .filter(([key]) => key.length <= 205 && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(key))
      .slice(-MAX_HISTORY_PROJECTS);
    for (const [key, sessionValue] of entries) {
      if (!sessionValue || typeof sessionValue !== "object" || Array.isArray(sessionValue)) continue;
      const session = sessionValue as Record<string, unknown>;
      projectSessions[key] = {
        messages: normalizeMessages(session.messages, MAX_HISTORY_MESSAGES, MAX_HISTORY_MESSAGE_LENGTH),
        pendingRequest: typeof session.pendingRequest === "string" ? session.pendingRequest.slice(0, MAX_HISTORY_MESSAGE_LENGTH) : "",
        attachments: Array.isArray(session.attachments) ? session.attachments.filter((item): item is string => typeof item === "string").slice(0, 10).map(item => item.slice(0, 200)) : [],
        pendingSetupRequest: typeof session.pendingSetupRequest === "string" ? session.pendingSetupRequest.slice(0, MAX_HISTORY_MESSAGE_LENGTH) : "",
      };
    }
  }
  const snapshot: KsiSnapshot = {
    version: 2,
    updatedAt: raw.updatedAt,
    mode,
    project,
    chatVisible: raw.chatVisible !== false,
    messages,
    pendingRequest: typeof raw.pendingRequest === "string" ? raw.pendingRequest.slice(0, MAX_MESSAGE_LENGTH) : "",
    projectSessions,
    pendingSetupRequest: typeof raw.pendingSetupRequest === "string" ? raw.pendingSetupRequest.slice(0, MAX_MESSAGE_LENGTH) : "",
  };
  return new TextEncoder().encode(JSON.stringify(snapshot)).length <= MAX_SNAPSHOT_BYTES ? snapshot : null;
}

async function readLocal(): Promise<KsiSnapshot | null> {
  try { const { value } = await getKsiLocalValue(STORAGE_KEY); return value ? normalizeSnapshot(JSON.parse(value)) : null; }
  catch (error) { console.warn("[KSI storage] Não foi possível ler o armazenamento local.", error); return null; }
}

let localMutation: Promise<void> = Promise.resolve();
/** Serialize local writes and refuse an older snapshot that arrives after a newer one. */
async function writeLocal(snapshot: KsiSnapshot): Promise<void> {
  const previous = localMutation;
  let release!: () => void;
  localMutation = new Promise<void>(resolve => { release = resolve; });
  await previous;
  try {
    const { value } = await getKsiLocalValue(STORAGE_KEY);
    if (value) {
      try {
        const current = normalizeSnapshot(JSON.parse(value));
        if (current && Date.parse(current.updatedAt) > Date.parse(snapshot.updatedAt)) return;
      } catch { /* Replace a corrupt local snapshot with the validated value. */ }
    }
    await setKsiLocalValue(STORAGE_KEY, JSON.stringify(snapshot));
  } finally {
    release();
  }
}

async function readCloud(): Promise<KsiSnapshot | null> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return null;
  try {
    const result = await new Promise<Awaited<ReturnType<typeof supabase.auth.getUser>>>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("timeout")), 4_000);
      void supabase.auth.getUser().then(value => {
        window.clearTimeout(timeout);
        resolve(value);
      }, error => {
        window.clearTimeout(timeout);
        reject(error);
      });
    });
    if (result.error || !result.data.user) return null;
    return normalizeSnapshot(result.data.user.user_metadata?.ksi_snapshot);
  } catch { return null; }
}

export async function loadKsiSnapshot(): Promise<KsiSnapshot | null> {
  installKsiSyncListeners();
  const [local, cloud] = await Promise.all([readLocal(), readCloud()]);
  const newest = !local ? cloud : !cloud ? local : Date.parse(cloud.updatedAt) > Date.parse(local.updatedAt) ? cloud : local;
  if (newest) {
    await writeLocal(newest).catch(error => console.warn("[KSI storage] Falha ao atualizar cópia local.", error));
    if (local && newest === local && (!cloud || Date.parse(local.updatedAt) > Date.parse(cloud.updatedAt))) void syncKsiSnapshot(local);
  }
  // Compare local and cloud before flushing queued writes; an older offline
  // device must never overwrite a newer session from another device.
  void flushKsiOutbox();
  return newest;
}

export async function saveKsiSnapshot(input: Omit<KsiSnapshot, "version" | "updatedAt">): Promise<void> {
  installKsiSyncListeners();
  const snapshot = normalizeSnapshot({ ...input, version: 2, updatedAt: new Date().toISOString() });
  if (!snapshot) throw new Error("Os dados locais excederam o limite de segurança de 1 MB.");
  await writeLocal(snapshot); await syncKsiSnapshot(snapshot);
}

type OutboxItem = { id: string; createdAt: string; snapshot: KsiSnapshot };
async function readOutbox(): Promise<OutboxItem[]> {
  try {
    const { value } = await getKsiLocalValue(OUTBOX_KEY); if (!value) return [];
    const parsed: unknown = JSON.parse(value); if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is OutboxItem => !!item && typeof item === "object" && typeof (item as OutboxItem).id === "string" && !!normalizeSnapshot((item as OutboxItem).snapshot)).slice(-MAX_OUTBOX_ITEMS);
  } catch { return []; }
}
async function writeOutbox(items: OutboxItem[]) { await setKsiLocalValue(OUTBOX_KEY, JSON.stringify(items.slice(-MAX_OUTBOX_ITEMS))); }

/** Serialize read/modify/write operations so concurrent saves cannot erase a newer outbox item. */
async function mutateOutbox(update: (items: OutboxItem[]) => OutboxItem[]): Promise<void> {
  const previous = outboxMutation;
  let release!: () => void;
  outboxMutation = new Promise<void>(resolve => { release = resolve; });
  await previous;
  try {
    const current = await readOutbox();
    await writeOutbox(update(current));
  } finally {
    release();
  }
}

async function enqueueSnapshot(snapshot: KsiSnapshot) {
  await mutateOutbox(() => [{
    id: "snapshot-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2),
    createdAt: new Date().toISOString(),
    snapshot,
  }]);
}

export async function flushKsiOutbox(): Promise<boolean> {
  if (syncInFlight) {
    syncRequestedWhileBusy = true;
    return syncInFlight;
  }
  syncInFlight = (async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return false;
    try {
      // A new snapshot can be queued while a network write is in flight. Remove
      // only the exact item that was uploaded, then send the newer item as well.
      for (let attempt = 0; attempt < 3; attempt++) {
        const items = await readOutbox();
        const newest = items[items.length - 1];
        if (!newest) return true;
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) return false;
        const cloudSnapshot = normalizeSnapshot(data.user.user_metadata?.ksi_snapshot);
        if (cloudSnapshot && Date.parse(cloudSnapshot.updatedAt) > Date.parse(newest.snapshot.updatedAt)) {
          // Cloud wins when it is demonstrably newer; retain it locally and
          // discard only the stale queued write rather than clobbering another device.
          await writeLocal(cloudSnapshot);
          await mutateOutbox(current => current.filter(item => item.id !== newest.id));
          continue;
        }
        const { error: updateError } = await supabase.auth.updateUser({ data: { ksi_snapshot: newest.snapshot } });
        if (updateError) {
          console.warn("[KSI sync] Fila local mantida para nova tentativa.", updateError.message);
          return false;
        }
        await mutateOutbox(current => current.filter(item => item.id !== newest.id));
      }
      return (await readOutbox()).length === 0;
    } catch (error) {
      console.warn("[KSI sync] Fila local mantida para nova tentativa.", error);
      return false;
    }
  })().finally(() => {
    syncInFlight = null;
    if (syncRequestedWhileBusy) {
      syncRequestedWhileBusy = false;
      void flushKsiOutbox();
    }
  });
  return syncInFlight;
}
export async function getKsiPendingSyncCount(): Promise<number> { return (await readOutbox()).length; }
export async function syncKsiSnapshot(snapshot: KsiSnapshot): Promise<boolean> { await enqueueSnapshot(snapshot); return flushKsiOutbox(); }


export type KsiDurableChatMessage = { role: "user" | "assistant"; text: string; agent?: string };

/** Load the complete cloud history for one repository, in stable message order. */
export async function loadKsiProjectChat(repository: string): Promise<KsiDurableChatMessage[]> {
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repository) || repository.split("/").some(part => part === "." || part === "..")) {
    throw new Error("Repositório inválido para recuperar o histórico.");
  }
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return [];
  const { data: chat, error: chatError } = await supabase
    .from("ksi_project_chats")
    .select("id")
    .eq("user_id", auth.user.id)
    .eq("repository", repository)
    .maybeSingle();
  if (chatError) throw new Error("Não foi possível consultar o chat persistente do repositório.");
  if (!chat) return [];

  const messages: KsiDurableChatMessage[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("ksi_project_chat_messages")
      .select("role,body,agent")
      .eq("chat_id", chat.id)
      .eq("user_id", auth.user.id)
      .eq("repository", repository)
      .order("ordinal", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error("Não foi possível carregar o histórico completo do repositório.");
    for (const row of data ?? []) {
      if ((row.role === "user" || row.role === "assistant") && typeof row.body === "string") {
        messages.push({ role: row.role, text: row.body, ...(typeof row.agent === "string" ? { agent: row.agent } : {}) });
      }
    }
    if (!data || data.length < pageSize) break;
  }
  return messages;
}

/** Upsert the full visible transcript by ordinal; repeated saves are idempotent. */
export async function saveKsiProjectChat(repository: string, messages: KsiDurableChatMessage[]): Promise<boolean> {
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repository) || repository.split("/").some(part => part === "." || part === "..")) {
    throw new Error("Repositório inválido para salvar o histórico.");
  }
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return false;
  const now = new Date().toISOString();
  const { data: chat, error: chatError } = await supabase
    .from("ksi_project_chats")
    .upsert({
      user_id: auth.user.id,
      repository,
      title: messages.find(message => message.role === "user")?.text.slice(0, 120) ?? "",
      updated_at: now,
      last_message_at: messages.length ? now : null,
    }, { onConflict: "user_id,repository" })
    .select("id")
    .single();
  if (chatError || !chat) throw new Error("Não foi possível salvar o chat persistente do repositório.");

  const pageSize = 100;
  for (let offset = 0; offset < messages.length; offset += pageSize) {
    const rows = messages.slice(offset, offset + pageSize).map((message, index) => ({
      chat_id: chat.id,
      user_id: auth.user.id,
      repository,
      ordinal: offset + index,
      role: message.role,
      body: message.text.slice(0, 8000),
      agent: message.agent?.slice(0, 100) ?? null,
    }));
    const { error } = await supabase
      .from("ksi_project_chat_messages")
      .upsert(rows, { onConflict: "chat_id,ordinal" });
    if (error) throw new Error("Não foi possível persistir todas as mensagens do repositório.");
  }
  return true;
}


/** Merge a local offline tail onto the authoritative remote transcript without duplicating the overlap. */
export function mergeKsiProjectChatHistory(
  remote: KsiDurableChatMessage[],
  local: KsiDurableChatMessage[],
): KsiDurableChatMessage[] {
  if (!remote.length) return [...local];
  if (!local.length) return [...remote];
  const same = (left: KsiDurableChatMessage, right: KsiDurableChatMessage) =>
    left.role === right.role && left.text === right.text && (left.agent ?? "") === (right.agent ?? "");
  const containsTranscript = (container: KsiDurableChatMessage[], candidate: KsiDurableChatMessage[]) => {
    if (candidate.length > container.length) return false;
    for (let start = 0; start <= container.length - candidate.length; start++) {
      if (candidate.every((message, index) => same(message, container[start + index]))) return true;
    }
    return false;
  };

  // One transcript may simply be an older contiguous snapshot of the other.
  // In that case keep the longer source without manufacturing a conflict.
  if (containsTranscript(remote, local)) return [...remote];
  if (containsTranscript(local, remote)) return [...local];

  const maximumOverlap = Math.min(remote.length, local.length);
  for (let overlap = maximumOverlap; overlap > 0; overlap--) {
    const remoteTail = remote.slice(-overlap);
    if (remoteTail.every((message, index) => same(message, local[index]))) {
      return [...remote, ...local.slice(overlap)];
    }
  }

  // If there is no provable sequential boundary, preserve both branches of
  // the conversation. Never silently discard offline messages; mark the
  // divergence so a person can identify the point where the histories split.
  let commonPrefix = 0;
  while (commonPrefix < maximumOverlap && same(remote[commonPrefix], local[commonPrefix])) {
    commonPrefix++;
  }
  return [
    ...remote,
    {
      role: "assistant",
      agent: "KSI — CONFLITO DE SINCRONIZAÇÃO",
      text: "O histórico local e o remoto divergiram e não possuem uma sequência comum comprovável. A cópia local foi preservada abaixo para evitar perda de mensagens.",
    },
    ...local.slice(commonPrefix),
  ];
}

/** Reconcile the active local transcript after connectivity returns. */
export async function reconcileKsiProjectChat(
  repository: string,
  localMessages: KsiDurableChatMessage[],
): Promise<KsiDurableChatMessage[]> {
  const remoteMessages = await loadKsiProjectChat(repository);
  const merged = mergeKsiProjectChatHistory(remoteMessages, localMessages);
  if (merged.length) await saveKsiProjectChat(repository, merged);
  return merged;
}
