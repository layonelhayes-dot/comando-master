import { getKsiLocalValue, setKsiLocalValue } from "@/lib/ksi-core/native";
import { supabase } from "@/integrations/supabase/client";

export type KsiMessage = { role: "user" | "assistant"; text: string; agent?: string };
export type KsiSnapshot = { version: 1; updatedAt: string; mode: "Criar" | "Conversar" | "Analisar"; project: string; chatVisible: boolean; messages: KsiMessage[]; pendingRequest: string };

const STORAGE_KEY = "snapshot.v1";
const OUTBOX_KEY = "outbox.v1";
const MAX_OUTBOX_ITEMS = 20;
let syncInFlight: Promise<boolean> | null = null;
let syncRequestedWhileBusy = false;
let outboxMutation: Promise<void> = Promise.resolve();
let syncListenersInstalled = false;
const MAX_MESSAGES = 60;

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
const MAX_SNAPSHOT_BYTES = 150_000;

function normalizeSnapshot(value: unknown): KsiSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<KsiSnapshot>;
  if (raw.version !== 1 || typeof raw.updatedAt !== "string" || !Number.isFinite(Date.parse(raw.updatedAt))) return null;
  const mode = raw.mode === "Conversar" || raw.mode === "Analisar" ? raw.mode : "Criar";
  const messages = Array.isArray(raw.messages) ? raw.messages.slice(-MAX_MESSAGES).filter((item): item is KsiMessage =>
    !!item && typeof item === "object" && ((item as KsiMessage).role === "user" || (item as KsiMessage).role === "assistant") && typeof (item as KsiMessage).text === "string",
  ).map(item => ({ role: item.role, text: item.text.slice(0, MAX_MESSAGE_LENGTH), ...(typeof item.agent === "string" ? { agent: item.agent.slice(0, 100) } : {}) })) : [];
  const snapshot: KsiSnapshot = { version: 1, updatedAt: raw.updatedAt, mode, project: typeof raw.project === "string" ? raw.project.slice(0, 120) : "comando-master", chatVisible: raw.chatVisible !== false, messages, pendingRequest: typeof raw.pendingRequest === "string" ? raw.pendingRequest.slice(0, MAX_MESSAGE_LENGTH) : "" };
  return new TextEncoder().encode(JSON.stringify(snapshot)).length <= MAX_SNAPSHOT_BYTES ? snapshot : null;
}

async function readLocal(): Promise<KsiSnapshot | null> {
  try { const { value } = await getKsiLocalValue(STORAGE_KEY); return value ? normalizeSnapshot(JSON.parse(value)) : null; }
  catch (error) { console.warn("[KSI storage] Não foi possível ler o armazenamento local.", error); return null; }
}
async function writeLocal(snapshot: KsiSnapshot): Promise<void> { await setKsiLocalValue(STORAGE_KEY, JSON.stringify(snapshot)); }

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
  void flushKsiOutbox();
  const [local, cloud] = await Promise.all([readLocal(), readCloud()]);
  const newest = !local ? cloud : !cloud ? local : Date.parse(cloud.updatedAt) > Date.parse(local.updatedAt) ? cloud : local;
  if (newest) {
    await writeLocal(newest).catch(error => console.warn("[KSI storage] Falha ao atualizar cópia local.", error));
    if (local && newest === local && (!cloud || Date.parse(local.updatedAt) > Date.parse(cloud.updatedAt))) void syncKsiSnapshot(local);
  }
  return newest;
}

export async function saveKsiSnapshot(input: Omit<KsiSnapshot, "version" | "updatedAt">): Promise<void> {
  installKsiSyncListeners();
  const snapshot = normalizeSnapshot({ ...input, version: 1, updatedAt: new Date().toISOString() });
  if (!snapshot) throw new Error("Os dados locais excederam o limite de segurança de 150 KB.");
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
