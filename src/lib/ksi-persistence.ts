import { Preferences } from "@capacitor/preferences";
import { supabase } from "@/integrations/supabase/client";

export type KsiMessage = { role: "user" | "assistant"; text: string; agent?: string };
export type KsiSnapshot = {
  version: 1;
  updatedAt: string;
  mode: "Criar" | "Conversar" | "Analisar";
  project: string;
  chatVisible: boolean;
  messages: KsiMessage[];
  pendingRequest: string;
};

const STORAGE_KEY = "ksi.snapshot.v1";
const OUTBOX_KEY = "ksi.outbox.v1";
const MAX_OUTBOX_ITEMS = 20;
let syncInFlight: Promise<boolean> | null = null;
const MAX_MESSAGES = 60;
const MAX_MESSAGE_LENGTH = 8_000;
const MAX_SNAPSHOT_BYTES = 150_000;

function normalizeSnapshot(value: unknown): KsiSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<KsiSnapshot>;
  if (raw.version !== 1 || typeof raw.updatedAt !== "string") return null;
  const mode = raw.mode === "Conversar" || raw.mode === "Analisar" ? raw.mode : "Criar";
  const messages = Array.isArray(raw.messages)
    ? raw.messages.slice(-MAX_MESSAGES).filter((item): item is KsiMessage =>
        !!item && typeof item === "object" &&
        ((item as KsiMessage).role === "user" || (item as KsiMessage).role === "assistant") &&
        typeof (item as KsiMessage).text === "string",
      ).map((item) => ({
        role: item.role,
        text: item.text.slice(0, MAX_MESSAGE_LENGTH),
        ...(typeof item.agent === "string" ? { agent: item.agent.slice(0, 100) } : {}),
      }))
    : [];
  const snapshot: KsiSnapshot = {
    version: 1,
    updatedAt: raw.updatedAt,
    mode,
    project: typeof raw.project === "string" ? raw.project.slice(0, 120) : "comando-master",
    chatVisible: raw.chatVisible !== false,
    messages,
    pendingRequest: typeof raw.pendingRequest === "string" ? raw.pendingRequest.slice(0, MAX_MESSAGE_LENGTH) : "",
  };
  return new TextEncoder().encode(JSON.stringify(snapshot)).length <= MAX_SNAPSHOT_BYTES ? snapshot : null;
}

async function readLocal(): Promise<KsiSnapshot | null> {
  try {
    const { value } = await Preferences.get({ key: STORAGE_KEY });
    if (!value) return null;
    return normalizeSnapshot(JSON.parse(value));
  } catch (error) {
    console.warn("[KSI storage] Não foi possível ler o armazenamento local.", error);
    return null;
  }
}

async function writeLocal(snapshot: KsiSnapshot): Promise<void> {
  await Preferences.set({ key: STORAGE_KEY, value: JSON.stringify(snapshot) });
}

async function readCloud(): Promise<KsiSnapshot | null> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return null;
  try {
    const result = await Promise.race([
      supabase.auth.getUser(),
      new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("timeout")), 4_000)),
    ]);
    if (result.error || !result.data.user) return null;
    return normalizeSnapshot(result.data.user.user_metadata?.ksi_snapshot);
  } catch {
    return null;
  }
}

export async function loadKsiSnapshot(): Promise<KsiSnapshot | null> {
  const [local, cloud] = await Promise.all([readLocal(), readCloud()]);
  const newest = !local ? cloud : !cloud ? local :
    Date.parse(cloud.updatedAt) > Date.parse(local.updatedAt) ? cloud : local;
  if (newest) {
    await writeLocal(newest).catch((error) => console.warn("[KSI storage] Falha ao atualizar cópia local.", error));
    if (local && newest === local && (!cloud || Date.parse(local.updatedAt) > Date.parse(cloud.updatedAt))) {
      void syncKsiSnapshot(local);
    }
  }
  return newest;
}

export async function saveKsiSnapshot(input: Omit<KsiSnapshot, "version" | "updatedAt">): Promise<void> {
  const snapshot = normalizeSnapshot({ ...input, version: 1, updatedAt: new Date().toISOString() });
  if (!snapshot) throw new Error("Os dados locais excederam o limite de segurança de 150 KB.");
  await writeLocal(snapshot);
  await enqueueSnapshot(snapshot);
  await syncKsiSnapshot(snapshot);
}

type OutboxItem = { id: string; createdAt: string; snapshot: KsiSnapshot };

async function readOutbox(): Promise<OutboxItem[]> {
  try {
    const { value } = await Preferences.get({ key: OUTBOX_KEY });
    if (!value) return [];
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is OutboxItem =>
      !!item && typeof item === "object" &&
      typeof (item as OutboxItem).id === "string" &&
      !!normalizeSnapshot((item as OutboxItem).snapshot),
    ).slice(-MAX_OUTBOX_ITEMS);
  } catch {
    return [];
  }
}

async function writeOutbox(items: OutboxItem[]) {
  await Preferences.set({ key: OUTBOX_KEY, value: JSON.stringify(items.slice(-MAX_OUTBOX_ITEMS)) });
}

async function enqueueSnapshot(snapshot: KsiSnapshot) {
  const items = await readOutbox();
  const latest = items.filter(item => item.id !== "latest");
  latest.push({ id: "latest", createdAt: new Date().toISOString(), snapshot });
  await writeOutbox(latest);
}

/** Flushes the durable local outbox to the signed-in Supabase account. */
export async function flushKsiOutbox(): Promise<boolean> {
  if (syncInFlight) return syncInFlight;
  syncInFlight = (async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return false;
    const items = await readOutbox();
    if (!items.length) return true;
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return false;
      const newest = items[items.length - 1]?.snapshot;
      if (!newest) return false;
      const { error: updateError } = await supabase.auth.updateUser({
        data: { ksi_snapshot: newest },
      });
      if (updateError) {
        console.warn("[KSI sync] Fila local mantida para nova tentativa.", updateError.message);
        return false;
      }
      await writeOutbox([]);
      return true;
    } catch (error) {
      console.warn("[KSI sync] Fila local mantida para nova tentativa.", error);
      return false;
    }
  })().finally(() => { syncInFlight = null; });
  return syncInFlight;
}

export async function getKsiPendingSyncCount(): Promise<number> {
  return (await readOutbox()).length;
}

export async function syncKsiSnapshot(snapshot: KsiSnapshot): Promise<boolean> {
  await enqueueSnapshot(snapshot);
  return flushKsiOutbox();
}
