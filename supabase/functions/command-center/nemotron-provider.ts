export const NEMOTRON_MODEL = "nvidia/nemotron-3-ultra-550b-a55b";
export const NEMOTRON_CHAT_COMPLETIONS_URL = "https://integrate.api.nvidia.com/v1/chat/completions";

export type NemotronMessage = { role: "system" | "user" | "assistant"; content: string };

export function buildNemotronPayload(
  messages: NemotronMessage[],
  options: { maxTokens?: number; jsonMode?: boolean } = {},
) {
  if (!Array.isArray(messages) || messages.length < 1 ||
      messages.some((message) => !message || !["system", "user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" || message.content.length > 30000)) {
    throw new Error("Mensagens inválidas para o Nemotron.");
  }
  const maxTokens = options.maxTokens ?? 2400;
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 8192) {
    throw new Error("Limite de tokens inválido para o Nemotron.");
  }
  return {
    model: NEMOTRON_MODEL,
    messages,
    temperature: 0.2,
    max_tokens: maxTokens,
    chat_template_kwargs: { enable_thinking: true },
    stream: false,
    ...(options.jsonMode ? { response_format: { type: "json_object" } } : {}),
  };
}

export function extractNemotronContent(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const choices = (data as { choices?: Array<{ message?: { content?: unknown } }> }).choices;
  const content = choices?.[0]?.message?.content;
  return typeof content === "string" ? content.trim() : "";
}
