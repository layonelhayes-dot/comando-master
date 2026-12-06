export const STINGER_DIABLO_MODEL = "gpt-6.2-astra" as const;
export const STINGER_DIABLO_REASONING_EFFORT = "max" as const;

export function getStingerDiabloRequestConfig() {
  return {
    model: STINGER_DIABLO_MODEL,
    reasoning: { effort: STINGER_DIABLO_REASONING_EFFORT },
    service_tier: "fast",
    max_output_tokens: 5000,
  } as const;
}

export function isStingerReasoningMode(value: unknown): value is "standard" | "diablo" {
  return value === "standard" || value === "diablo";
}
