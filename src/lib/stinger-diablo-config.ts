export const STINGER_DIABLO_MODEL = "gpt-6.2-astra" as const;
export const STINGER_DIABLO_REASONING_EFFORT = "max" as const;
export const STINGER_DIABLO_REASONING_MODE = "pro" as const;
export const STINGER_DIABLO_MAX_OUTPUT_TOKENS = 25_000 as const;

export function getStingerDiabloRequestConfig() {
  return {
    model: STINGER_DIABLO_MODEL,
    reasoning: {
      effort: STINGER_DIABLO_REASONING_EFFORT,
      mode: STINGER_DIABLO_REASONING_MODE,
    },
    service_tier: "fast",
    max_output_tokens: STINGER_DIABLO_MAX_OUTPUT_TOKENS,
  } as const;
}

export function isStingerReasoningMode(value: unknown): value is "standard" | "diablo" {
  return value === "standard" || value === "diablo";
}
