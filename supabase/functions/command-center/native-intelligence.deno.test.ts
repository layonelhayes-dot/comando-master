import { assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@1";
import {
  INTELLIGENCE_AGENTS,
  resolveIntelligenceAgent,
  runNativeAgent,
  validateAgentRequest,
  type AgentMemory,
  type IntelligenceEngine,
} from "./native-intelligence.ts";

const task = {
  agentId: "ksi-programmer" as const,
  taskKind: "implementation" as const,
  prompt: "Proponha uma implementação segura.",
  taskId: "task-12345678",
  userId: "user-1",
  project: "owner/repo",
};

Deno.test("registra agentes KSI com identidades e permissões próprias", () => {
  assertEquals(INTELLIGENCE_AGENTS["ksi-programmer"].toolsEnabled, false);
  assertEquals(INTELLIGENCE_AGENTS["ksi-test-engineer"].permissions.includes("run_tests"), true);
  assertEquals(INTELLIGENCE_AGENTS["ksi-programmer"].memoryNamespace !== INTELLIGENCE_AGENTS["ksi-test-engineer"].memoryNamespace, true);
});

Deno.test("rejeita agente e tipo de tarefa incompatíveis", () => {
  assertThrows(() => resolveIntelligenceAgent("unknown-agent"));
  assertThrows(() => validateAgentRequest({ ...task, agentId: "ksi-test-engineer" }));
});

Deno.test("mantém identidade do agente e usa fallback apenas quando motor primário falha", async () => {
  const calls: string[] = [];
  const openai: IntelligenceEngine = {
    id: "openai",
    async generate() { calls.push("openai"); throw new Error("temporariamente indisponível"); },
  };
  const nemotron: IntelligenceEngine = {
    id: "nemotron",
    async generate(input) {
      calls.push("nemotron");
      assertEquals(input.agentId, "ksi-programmer");
      assertEquals(input.systemInstruction.includes("agente nativo de programação"), true);
      return { text: "Plano de implementação", engine: "nemotron", model: "nemotron-test" };
    },
  };
  const result = await runNativeAgent({ ...task, engines: { openai, nemotron } });
  assertEquals(calls, ["openai", "nemotron"]);
  assertEquals(result.agentId, "ksi-programmer");
  assertEquals(result.engine, "nemotron");
  assertEquals(result.fallbackUsed, true);
});

Deno.test("memória é isolada por agente, usuário e projeto e filtra credenciais", async () => {
  let loadedScope = "";
  const memory: AgentMemory = {
    async load(agentId, userId, project) {
      loadedScope = [agentId, userId, project].join("|");
      return ["Preferir testes pequenos.", "api_key=segredo"];
    },
    async save() {},
  };
  let receivedPrompt = "";
  const engine: IntelligenceEngine = {
    id: "openai",
    async generate(input) {
      receivedPrompt = input.prompt;
      return { text: "Casos de teste", engine: "openai", model: "gpt-test" };
    },
  };
  const result = await runNativeAgent({
    ...task,
    agentId: "ksi-test-engineer",
    taskKind: "testing",
    engines: { openai: engine },
    memory,
  });
  assertEquals(loadedScope, "ksi-test-engineer|user-1|owner/repo");
  assertEquals(receivedPrompt.includes("Preferir testes pequenos."), true);
  assertEquals(receivedPrompt.includes("segredo"), false);
  assertEquals(result.memoryUsed, 1);
});

Deno.test("falha explicitamente quando nenhum motor designado está disponível", async () => {
  await assertRejects(
    () => runNativeAgent({ ...task, engines: {} }),
    Error,
    "Nenhum motor de inteligência compatível está disponível.",
  );
});
