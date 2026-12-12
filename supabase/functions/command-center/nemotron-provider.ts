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
    stream: true,
    ...(options.jsonMode ? { response_format: { type: "json_object" } } : {}),
  };
}

export function extractNemotronContent(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const choices = (data as { choices?: Array<{ message?: { content?: unknown } }> }).choices;
  const content = choices?.[0]?.message?.content;
  return typeof content === "string" ? content.trim() : "";
}

export type NemotronStreamUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

export async function consumeNemotronStream(
  body: ReadableStream<Uint8Array>,
): Promise<{ content: string; usage?: NemotronStreamUsage }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let usage: NemotronStreamUsage | undefined;

  const processEvents = (final = false) => {
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = final ? "" : (events.pop() ?? "");
    for (const event of events) {
      const data = event.split(/\r?\n/)
        .filter(line => line.startsWith("data:"))
        .map(line => line.slice(5).trim())
        .join("\n");
      if (!data || data === "[DONE]") continue;
      let payload: {
        choices?: Array<{ delta?: { content?: unknown } }>;
        usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; total_tokens?: unknown };
      };
      try {
        payload = JSON.parse(data);
      } catch {
        throw new Error("A NVIDIA enviou um evento de streaming inválido.");
      }
      const delta = payload.choices?.[0]?.delta?.content;
      if (typeof delta === "string") content += delta;
      const raw = payload.usage;
      const valid = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
      if (raw && valid(raw.prompt_tokens) && valid(raw.completion_tokens)) {
        usage = {
          inputTokens: raw.prompt_tokens as number,
          outputTokens: raw.completion_tokens as number,
          totalTokens: valid(raw.total_tokens)
            ? raw.total_tokens as number
            : (raw.prompt_tokens as number) + (raw.completion_tokens as number),
        };
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      processEvents();
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      buffer += "\n\n";
      processEvents(true);
    }
  } finally {
    reader.releaseLock();
  }
  return { content: content.trim(), ...(usage ? { usage } : {}) };
}
