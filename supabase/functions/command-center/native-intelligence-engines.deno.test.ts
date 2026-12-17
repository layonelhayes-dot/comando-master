import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { ProviderOutcomeUncertainError } from "./native-intelligence.ts";
import {
  createNativeIntelligenceEngines,
  createOpenAIIntelligenceEngine,
  createNemotronIntelligenceEngine,
} from "./native-intelligence-engines.ts";
import type { EngineRequest } from "./native-intelligence.ts";

const request: EngineRequest = {
  agentId: "ksi-programmer",
  taskKind: "implementation",
  systemInstruction: "Agente KSI de programação.",
  prompt: "Analise este pequeno pedido.",
  taskId: "task-12345678",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.test("OpenAI adapter sends bounded chat request and reports usage", async () => {
  let sent: Record<string, unknown> = {};
  const engine = createOpenAIIntelligenceEngine("test-key", {
    fetchImpl: async (_input, init) => {
      sent = JSON.parse(String(init?.body));
      return jsonResponse({
        choices: [{ message: { content: "Plano KSI" } }],
        usage: { prompt_tokens: 12, completion_tokens: 7 },
      });
    },
  });
  const result = await engine.generate(request);
  assertEquals(sent.model, "gpt-4.1");
  assertEquals(result.text, "Plano KSI");
  assertEquals(result.engine, "openai");
  assertEquals(result.inputTokens, 12);
  assertEquals(result.outputTokens, 7);
});

Deno.test("Nemotron adapter sends the existing Nemotron 3 Ultra contract", async () => {
  let sent: Record<string, unknown> = {};
  const engine = createNemotronIntelligenceEngine("test-key", {
    fetchImpl: async (_input, init) => {
      sent = JSON.parse(String(init?.body));
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Resposta "}}]}\n\n'));
          controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Nemotron"}}]}\n\n'));
          controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
          controller.close();
        },
      });
      return new Response(stream, { status: 200 });
    },
  });
  const result = await engine.generate(request);
  assertEquals(sent.model, "nvidia/nemotron-3-ultra-550b-a55b");
  assertEquals(result.text, "Resposta Nemotron");
  assertEquals(result.engine, "nemotron");
});

Deno.test("engine factory includes only explicitly supplied credentials", () => {
  const engines = createNativeIntelligenceEngines({});
  assertEquals(Object.keys(engines).length, 0);
});

Deno.test("adapters reject missing credentials and oversized input", async () => {
  let missing = false;
  try { createOpenAIIntelligenceEngine(""); } catch { missing = true; }
  assertEquals(missing, true);
  const engine = createNemotronIntelligenceEngine("test-key");
  await assertRejects(
    () => engine.generate({ ...request, prompt: "x".repeat(40_001) }),
    Error,
    "Solicitação excede os limites permitidos para o motor KSI.",
  );
});

Deno.test("OpenAI transport loss and server errors are marked as uncertain outcomes", async () => {
  const timedOut = createOpenAIIntelligenceEngine("test-key", {
    fetchImpl: async () => { throw new DOMException("network timeout", "TimeoutError"); },
  });
  await assertRejects(
    () => timedOut.generate(request),
    ProviderOutcomeUncertainError,
    "fallback automático bloqueado",
  );

  const serverError = createOpenAIIntelligenceEngine("test-key", {
    fetchImpl: async () => jsonResponse({ error: "temporary" }, 503),
  });
  await assertRejects(
    () => serverError.generate(request),
    ProviderOutcomeUncertainError,
    "HTTP 503",
  );
});

Deno.test("provider errors are surfaced without leaking response bodies", async () => {
  const engine = createOpenAIIntelligenceEngine("test-key", {
    fetchImpl: async () => new Response("private provider payload", { status: 429 }),
  });
  await assertRejects(() => engine.generate(request), Error, "OpenAI recusou a solicitação do agente KSI (HTTP 429).");
});
