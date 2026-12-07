export const STINGER_OPENAI_CHAT_MODEL = "gpt-6-luna" as const;

export type StingerOpenAIInput = {
  system: string;
  message: string;
  maxOutputTokens?: number;
  jsonMode?: boolean;
  imageDataUrl?: string;
  imageDetail?: "low" | "high" | "auto";
};

function boundedOutputTokens(value: number | undefined): number {
  if (!Number.isFinite(value)) return 1800;
  return Math.min(8192, Math.max(128, Math.floor(value as number)));
}

/**
 * Build a Responses API request for KSI's fast conversational / multimodal path.
 * Luna is deliberately run at reasoning effort "none" for chat-style latency.
 */
export function buildStingerOpenAIRequest(input: StingerOpenAIInput): Record<string, unknown> {
  const userContent = input.imageDataUrl
    ? [
        { type: "input_text", text: input.message },
        {
          type: "input_image",
          image_url: input.imageDataUrl,
          detail: input.imageDetail ?? "high",
        },
      ]
    : input.message;

  return {
    model: STINGER_OPENAI_CHAT_MODEL,
    reasoning: { effort: "none" },
    max_output_tokens: boundedOutputTokens(input.maxOutputTokens),
    store: false,
    input: [
      { role: "system", content: input.system },
      { role: "user", content: userContent },
    ],
    ...(input.jsonMode ? { text: { format: { type: "json_object" } } } : {}),
  };
}

/** Extract only user-visible assistant text; never surface reasoning items. */
export function extractStingerOpenAIResponse(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("OpenAI retornou uma resposta inválida.");
  }
  const response = value as Record<string, unknown>;
  if (response.status === "failed" || response.status === "incomplete") {
    throw new Error("OpenAI retornou status " + String(response.status) + ".");
  }
  if (typeof response.output_text === "string" && response.output_text.trim()) {
    return response.output_text.trim();
  }
  const output = Array.isArray(response.output) ? response.output : [];
  const answer = output
    .filter((item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === "object" && !Array.isArray(item) &&
      (item as Record<string, unknown>).type === "message")
    .flatMap(item => Array.isArray(item.content) ? item.content : [])
    .filter((part): part is Record<string, unknown> =>
      Boolean(part) && typeof part === "object" && !Array.isArray(part) &&
      (part as Record<string, unknown>).type === "output_text")
    .map(part => typeof part.text === "string" ? part.text : "")
    .join("\n")
    .trim();
  if (!answer) throw new Error("OpenAI retornou uma resposta vazia.");
  return answer;
}
