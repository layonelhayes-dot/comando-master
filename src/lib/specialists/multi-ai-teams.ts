export const AI_PROVIDER_IDS = ["chatgpt", "gemini", "claude", "nemotron", "deepseek"] as const;
export type AiProviderId = typeof AI_PROVIDER_IDS[number];

export type CollaborationMode = "conversar" | "planejar" | "analisar" | "criar" | "ks-3d";
export type CollaborationComponent =
  | "stinger" | "ks-c" | "ks-bt" | "ks-3d" | "ks-t" | "ks-s" | "ks-v"
  | "ks-i" | "ks-n" | "ks-ts" | "ks-f" | "ks-db" | "ks-p";

export const AI_PROVIDER_LABELS: Readonly<Record<AiProviderId, string>> = Object.freeze({
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  claude: "Claude",
  nemotron: "Nemotron",
  deepseek: "DeepSeek",
});

export const DEFAULT_MODE_TEAMS: Readonly<Record<CollaborationMode, readonly AiProviderId[]>> = Object.freeze({
  conversar: ["gemini"],
  planejar: ["chatgpt", "gemini", "claude"],
  analisar: ["gemini", "chatgpt"],
  criar: ["chatgpt", "gemini", "claude", "nemotron"],
  "ks-3d": ["nemotron", "chatgpt", "gemini"],
});

export const DEFAULT_COMPONENT_TEAMS: Readonly<Record<CollaborationComponent, readonly AiProviderId[]>> = Object.freeze({
  stinger: ["chatgpt", "gemini", "claude", "nemotron", "deepseek"],
  "ks-c": ["chatgpt", "gemini", "claude"],
  "ks-bt": ["chatgpt", "gemini", "claude", "nemotron"],
  "ks-3d": ["nemotron", "chatgpt", "gemini"],
  "ks-t": ["gemini", "chatgpt", "claude"],
  "ks-s": ["claude", "chatgpt", "gemini", "nemotron"],
  "ks-v": ["claude", "chatgpt", "gemini"],
  "ks-i": ["chatgpt", "gemini", "claude"],
  "ks-n": ["chatgpt", "gemini", "claude"],
  "ks-ts": ["chatgpt", "gemini", "claude"],
  "ks-f": ["claude", "chatgpt", "gemini", "deepseek"],
  "ks-db": ["chatgpt", "claude", "deepseek", "gemini"],
  "ks-p": ["claude", "chatgpt", "gemini", "nemotron"],
});

export type MultiAiTeamPreferences = Readonly<{
  modes: Partial<Record<CollaborationMode, readonly AiProviderId[]>>;
  components: Partial<Record<CollaborationComponent, readonly AiProviderId[]>>;
}>;

export function isAiProviderId(value: unknown): value is AiProviderId {
  return typeof value === "string" && (AI_PROVIDER_IDS as readonly string[]).includes(value);
}

/** Validates an explicit provider roster without deduplicating or silently shrinking it. */
export function validateAiProviderTeam(value: unknown): readonly AiProviderId[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > AI_PROVIDER_IDS.length) {
    throw new Error("A equipe Multi-IA deve selecionar entre 1 e 5 provedores.");
  }
  if (!value.every(isAiProviderId)) throw new Error("A equipe Multi-IA contém um provedor desconhecido.");
  if (new Set(value).size !== value.length) throw new Error("A equipe Multi-IA não pode repetir provedores.");
  return Object.freeze([...value]);
}

function normalizeTeams<K extends string>(
  input: unknown,
  allowedKeys: readonly K[],
): Partial<Record<K, readonly AiProviderId[]>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const raw = input as Record<string, unknown>;
  const result: Partial<Record<K, readonly AiProviderId[]>> = {};
  for (const key of allowedKeys) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    try {
      result[key] = validateAiProviderTeam(raw[key]);
    } catch {
      // Corrupt or obsolete preferences are discarded; the caller uses defaults.
    }
  }
  return result;
}

/** Normalizes persisted user preferences; invalid teams fall back to defaults at call sites. */
export function normalizeMultiAiTeamPreferences(value: unknown): MultiAiTeamPreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { modes: {}, components: {} };
  const raw = value as Record<string, unknown>;
  return {
    modes: normalizeTeams(raw.modes, Object.keys(DEFAULT_MODE_TEAMS) as CollaborationMode[]),
    components: normalizeTeams(raw.components, Object.keys(DEFAULT_COMPONENT_TEAMS) as CollaborationComponent[]),
  };
}

export function getModeTeam(
  preferences: MultiAiTeamPreferences | undefined,
  mode: CollaborationMode,
): readonly AiProviderId[] {
  return preferences?.modes[mode] ?? DEFAULT_MODE_TEAMS[mode];
}

export function getComponentTeam(
  preferences: MultiAiTeamPreferences | undefined,
  component: CollaborationComponent,
): readonly AiProviderId[] {
  return preferences?.components[component] ?? DEFAULT_COMPONENT_TEAMS[component];
}
