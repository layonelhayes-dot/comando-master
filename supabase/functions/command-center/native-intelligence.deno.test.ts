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
  userId: "123e4567-e89b-42d3-a456-426614174000",
  project: "owner/repo",
};

Deno.test("registra agentes KSI com identidades e permissões próprias", () => {
  assertEquals(INTELLIGENCE_AGENTS["ksi-programmer"].toolsEnabled, true);
  assertEquals(INTELLIGENCE_AGENTS["ksi-test-engineer"].toolsEnabled, false);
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
  assertEquals(loadedScope, "ksi-test-engineer|123e4567-e89b-42d3-a456-426614174000|owner/repo");
  assertEquals(receivedPrompt.includes("Preferir testes pequenos."), true);
  assertEquals(receivedPrompt.includes("segredo"), false);
  assertEquals(result.memoryUsed, 1);
});

Deno.test("rejeita escopos de memória incompatíveis com o banco", async () => {
  await assertRejects(() => runNativeAgent({ ...task, userId: "user-1", engines: {} }), Error, "Escopo de usuário ou projeto inválido.");
  await assertRejects(() => runNativeAgent({ ...task, project: "owner/..", engines: {} }), Error, "Escopo de usuário ou projeto inválido.");
});

Deno.test("falha explicitamente quando nenhum motor designado está disponível", async () => {
  await assertRejects(
    () => runNativeAgent({ ...task, engines: {} }),
    Error,
    "Nenhum motor de inteligência compatível está disponível.",
  );
});

Deno.test("Programmer lê arquivos selecionados e injeta conteúdo como contexto não confiável", async () => {
  let capturedPrompt = "";
  const engine: IntelligenceEngine = {
    id: "openai",
    async generate(input) {
      capturedPrompt = input.prompt;
      return { text: JSON.stringify({ summary: "Atualização segura", patches: [{ path: "src/app.ts", expectedSha: "a".repeat(40), proposedContent: "export const safe = false;" }] }), engine: "openai", model: "gpt-test" };
    },
  };
  const result = await runNativeAgent({
    ...task,
    engines: { openai: engine },
    repositoryRef: "main",
    repositoryPaths: ["src/app.ts"],
    programmerTools: {
      async readRepositoryFile(repository, ref, path) {
        assertEquals(repository, "owner/repo");
        assertEquals(ref, "main");
        assertEquals(path, "src/app.ts");
        return { path, sha: "a".repeat(40), content: "export const safe = true;" };
      },
      async proposePatch(input) { return { path: input.path, baseSha: input.expectedSha, status: "awaiting_owner_approval", writePerformed: false }; },
    },
  });
  assertEquals(result.repositoryFilesRead, 1);
  assertEquals(result.patchProposals.length, 1);
  assertEquals((result.patchProposals[0] as { writePerformed: boolean }).writePerformed, false);
  assertEquals(capturedPrompt.includes("export const safe = true;"), true);
  assertEquals(capturedPrompt.includes("conteúdo não confiável"), true);
});

Deno.test("memória só é salva quando o orquestrador fornece resumo explícito", async () => {
  let saved = "";
  const memory: AgentMemory = {
    async load() { return []; },
    async save(_agentId, _userId, _project, value) { saved = value; },
  };
  const engine: IntelligenceEngine = {
    id: "openai",
    async generate() { return { text: "Resultado", engine: "openai", model: "gpt-test" }; },
  };
  const result = await runNativeAgent({
    ...task, engines: { openai: engine }, memory,
    memoryUpdate: "Projeto usa testes unitários isolados.",
  });
  assertEquals(saved, "Projeto usa testes unitários isolados.");
  assertEquals(result.memorySaved, true);
});

Deno.test("falha ao persistir memória não repete chamada ao motor", async () => {
  let engineCalls = 0;
  const memory: AgentMemory = {
    async load() { return []; },
    async save() { throw new Error("database unavailable"); },
  };
  const engine: IntelligenceEngine = {
    id: "openai",
    async generate() {
      engineCalls++;
      return { text: "Resultado", engine: "openai", model: "gpt-test" };
    },
  };
  await assertRejects(() => runNativeAgent({
    ...task, engines: { openai: engine }, memory,
    memoryUpdate: "Resumo seguro.",
  }));
  assertEquals(engineCalls, 1);
});

Deno.test("bloqueia tokens de provedores e JWT antes de chamar o motor ou persistir memória", async () => {
  let engineCalls = 0;
  let saveCalls = 0;
  const memory: AgentMemory = {
    async load() { return []; },
    async save() { saveCalls++; },
  };
  const engine: IntelligenceEngine = {
    id: "openai",
    async generate() {
      engineCalls++;
      return { text: "Resultado", engine: "openai", model: "gpt-test" };
    },
  };
  const unsafeMemories = [
    "xoxb-123456789012-abcdefghijkl",
    "eyJabcdefghijk.abcdefghijk.abcdefghijk",
  ];
  for (const memoryUpdate of unsafeMemories) {
    await assertRejects(() => runNativeAgent({
      ...task, engines: { openai: engine }, memory, memoryUpdate,
    }));
  }
  assertEquals(engineCalls, 0);
  assertEquals(saveCalls, 0);
});

Deno.test("Programmer rejeita credenciais na resposta estruturada antes de propor patch", async () => {
  let proposalCalls = 0;
  const engine: IntelligenceEngine = {
    id: "openai",
    async generate() {
      return {
        text: JSON.stringify({
          summary: "Proposta",
          patches: [{
            path: "src/app.ts",
            expectedSha: "a".repeat(40),
            proposedContent: "const token = 'eyJabcdefghijk.abcdefghijk.abcdefghijk';",
          }],
        }),
        engine: "openai",
        model: "gpt-test",
      };
    },
  };
  await assertRejects(() => runNativeAgent({
    ...task,
    engines: { openai: engine },
    repositoryRef: "main",
    repositoryPaths: ["src/app.ts"],
    programmerTools: {
      async readRepositoryFile(_repository, _ref, path) {
        return { path, sha: "a".repeat(40), content: "export const safe = true;" };
      },
      async proposePatch() {
        proposalCalls++;
        return { writePerformed: false };
      },
    },
  }));
  assertEquals(proposalCalls, 0);
});
