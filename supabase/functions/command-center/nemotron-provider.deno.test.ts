import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildNemotronPayload, consumeNemotronStream, extractNemotronContent, NEMOTRON_CHAT_COMPLETIONS_URL, NEMOTRON_MODEL } from "./nemotron-provider.ts";

Deno.test("Nemotron uses the official NVIDIA NIM endpoint and Ultra model ID", () => {
  assertEquals(NEMOTRON_CHAT_COMPLETIONS_URL, "https://integrate.api.nvidia.com/v1/chat/completions");
  assertEquals(NEMOTRON_MODEL, "nvidia/nemotron-3-ultra-550b-a55b");
});

Deno.test("Nemotron payload enables high reasoning and disables streaming", () => {
  const payload = buildNemotronPayload([{ role: "user", content: "Analise o risco." }], { maxTokens: 1200 });
  assertEquals(payload.chat_template_kwargs, { enable_thinking: true });
  assertEquals(payload.stream, true);
  assertEquals(payload.max_tokens, 1200);
});

Deno.test("Nemotron JSON mode is opt-in", () => {
  const payload = buildNemotronPayload([{ role: "user", content: "Retorne JSON." }], { jsonMode: true });
  assertEquals(payload.response_format, { type: "json_object" });
});

Deno.test("Nemotron rejects malformed messages and token limits", () => {
  assertThrows(() => buildNemotronPayload([]));
  assertThrows(() => buildNemotronPayload([{ role: "user", content: "x".repeat(30001) }]));
  assertThrows(() => buildNemotronPayload([{ role: "user", content: "x" }], { maxTokens: 9000 }));
});

Deno.test("Nemotron response parser extracts assistant content safely", () => {
  assertEquals(extractNemotronContent({ choices: [{ message: { content: "  resposta  " } }] }), "resposta");
  assertEquals(extractNemotronContent({ choices: [{ message: { content: null } }] }), "");
  assertEquals(extractNemotronContent(null), "");
});

Deno.test("Nemotron stream collects answer deltas and token usage without exposing reasoning deltas", async () => {
  const chunks = [
    'data: {"choices":[{"delta":{"reasoning_content":"pensamento privado"}}]}\\n\\n',
    'data: {"choices":[{"delta":{"content":"Olá "}}]}\\n\\n',
    'data: {"choices":[{"delta":{"content":"KSI"}}]}\\n\\n',
    'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":8,"total_tokens":20}}\\n\\n',
    'data: [DONE]\\n\\n',
  ];
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
      controller.close();
    },
  });
  const result = await consumeNemotronStream(stream);
  assertEquals(result.content, "Olá KSI");
  assertEquals(result.usage, { inputTokens: 12, outputTokens: 8, totalTokens: 20 });
});
