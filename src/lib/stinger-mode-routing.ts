export type StingerMode = "Criar" | "Conversar" | "Analisar" | "DIABLO";
export type StingerModeRouting = { provider: "openai" | "gemini"; activeAgents: string[]; useGeminiReview: boolean; reasoningMode: "standard" | "diablo" };
/** Enforces the product contract for each KSI operating mode. */
export function resolveStingerMode(mode: StingerMode): StingerModeRouting {
  switch (mode) {
    case "Conversar": return { provider: "gemini", activeAgents: ["GEMINI"], useGeminiReview: false, reasoningMode: "standard" };
    case "Analisar": return { provider: "openai", activeAgents: ["CHATGPT"], useGeminiReview: false, reasoningMode: "standard" };
    case "Criar": return { provider: "openai", activeAgents: ["GEMINI", "CHATGPT"], useGeminiReview: true, reasoningMode: "standard" };
    case "DIABLO": return { provider: "openai", activeAgents: ["CHATGPT"], useGeminiReview: false, reasoningMode: "diablo" };
  }
}
