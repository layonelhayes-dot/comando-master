import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  ProviderOutcomeUncertainError,
  runNativeAgent,
  type AgentMemory,
  type IntelligenceEngine,
} from "./native-intelligence.ts";
import {
  runStingerNativeAgentWorkflow,
  type NativeAgentInvocation,
} from "./native-agent-orchestration.ts";

const TASK_ID = "123e4567-e89b-42d3-a456-426614174001";
const USER_ID = "123e4567-e89b-42d3-a456-426614174000";
const REPOSITORY = "layonelhayes-dot/comando-master";
const HEAD_SHA = "a".repeat(40);
const FILE_SHA = "b".repeat(40);
const PATHS = ["src/auth.ts", "src/auth.test.ts"] as const;

function memoryKey(agentId: string, userId: string, project: string): string {
  return [agentId, userId, project].join("|");
}

Deno.test("integra Programmer, Test Engineer, memória e STINGER sem executar escrita ou testes KS-BT", async () => {
  const store = new Map<string, string[]>([
    [memoryKey("ksi-programmer", USER_ID, REPOSITORY), ["memória exclusiva do Programmer"]],
    [memoryKey("ksi-test-engineer", USER_ID, REPOSITORY), ["memória exclusiva do Test Engineer"]],
  ]);
  const memory: AgentMemory = {
    async load(agentId, userId, project) {
      return [...(store.get(memoryKey(agentId, userId, project)) ?? [])];
    },
    async save(agentId, userId, project, value) {
      const key = memoryKey(agentId, userId, project);
      store.set(key, [...(store.get(key) ?? []), value]);
    },
  };

  const prompts = new Map<string, string>();
  const engineCalls: string[] = [];
  const repositoryReads: string[] = [];
  const proposals: Array<Record<string, unknown>> = [];
  let ksBtExecutionCalls = 0;

  const programmerTools = {
    async readRepositoryFile(repository: string, ref: string, path: string) {
      assertEquals(repository, REPOSITORY);
      assertEquals(ref, HEAD_SHA);
      repositoryReads.push("programmer:" + path);
      return { path, sha: FILE_SHA, content: "export function authenticate() { return true; }" };
    },
    async proposePatch(input: {
      repository: string; ref: string; path: string; expectedSha: string; proposedContent: string;
    }) {
      const proposal = {
        path: input.path,
        baseSha: input.expectedSha,
        proposedContent: input.proposedContent,
        status: "awaiting_owner_approval",
        writePerformed: false,
      };
      proposals.push(proposal);
      return proposal;
    },
  };

  const testEngineerTools = {
    async readRepositoryFile(repository: string, ref: string, path: string) {
      assertEquals(repository, REPOSITORY);
      assertEquals(ref, HEAD_SHA);
      repositoryReads.push("test-engineer:" + path);
      return { path, sha: FILE_SHA, content: "test('authentication', () => {});" };
    },
    async runIsolatedTests() {
      ksBtExecutionCalls++;
      throw new Error("KS-BT execution must remain disabled in this integration test.");
    },
    async verifyAttestation() {
      return false;
    },
  };

  const runAgent = async (invocation: NativeAgentInvocation) => {
    const engineId = invocation.agentId === "ksi-programmer" ? "openai" : "nemotron";
    const responseText = invocation.agentId === "ksi-programmer"
      ? JSON.stringify({
          summary: "Corrigir e validar a autenticação.",
          patches: [{
            path: "src/auth.ts",
            expectedSha: FILE_SHA,
            proposedContent: "export function authenticate() { return false; }",
          }],
        })
      : JSON.stringify({
          summary: "Validar autenticação e rejeição de sessão inválida.",
          testCases: [
            { id: "AUTH-001", category: "positive", target: "credenciais válidas", expected: "sessão autorizada" },
            { id: "AUTH-002", category: "negative", target: "credenciais inválidas", expected: "acesso negado" },
            { id: "AUTH-003", category: "security", target: "token expirado", expected: "sessão rejeitada" },
          ],
        });

    const engine: IntelligenceEngine = {
      id: engineId,
      async generate(input) {
        engineCalls.push(invocation.agentId);
        prompts.set(invocation.agentId, input.prompt);
        assertEquals(input.taskId, TASK_ID);
        return { text: responseText, engine: engineId, model: "deterministic-test-engine" };
      },
    };

    return await runNativeAgent({
      ...invocation,
      engines: { [engineId]: engine },
      memory,
      ...(invocation.agentId === "ksi-programmer" ? { programmerTools } : { testEngineerTools }),
    });
  };

  const result = await runStingerNativeAgentWorkflow({
    taskId: TASK_ID,
    userId: USER_ID,
    project: REPOSITORY,
    headSha: HEAD_SHA,
    paths: PATHS,
    request: "Corrigir a autenticação e preparar validação de regressão.",
    memory,
    runProgrammer: runAgent,
    runTestEngineer: runAgent,
  });

  assertEquals(engineCalls, ["ksi-programmer", "ksi-test-engineer"]);
  assertEquals(repositoryReads, [
    "programmer:src/auth.ts",
    "programmer:src/auth.test.ts",
    "test-engineer:src/auth.ts",
    "test-engineer:src/auth.test.ts",
  ]);
  assertEquals(proposals.length, 1);
  assertEquals(proposals[0].writePerformed, false);
  assertEquals(result.programmer.patchProposals.length, 1);
  assertEquals(result.programmer.memorySaved, true);
  assertEquals(result.testEngineer.memorySaved, true);
  assertEquals(result.testEngineer.testPlan?.testCases.length, 3);
  assertEquals(result.testEngineer.testExecution, null);
  assertEquals(ksBtExecutionCalls, 0);

  assertEquals(prompts.get("ksi-programmer")?.includes("memória exclusiva do Programmer"), true);
  assertEquals(prompts.get("ksi-programmer")?.includes("memória exclusiva do Test Engineer"), false);
  assertEquals(prompts.get("ksi-test-engineer")?.includes("memória exclusiva do Test Engineer"), true);
  assertEquals(prompts.get("ksi-test-engineer")?.includes("memória exclusiva do Programmer"), false);

  const programmerMemories = store.get(memoryKey("ksi-programmer", USER_ID, REPOSITORY)) ?? [];
  const testEngineerMemories = store.get(memoryKey("ksi-test-engineer", USER_ID, REPOSITORY)) ?? [];
  assertEquals(programmerMemories.length, 2);
  assertEquals(testEngineerMemories.length, 2);
  assertEquals(programmerMemories[1].includes("Corrigir e validar a autenticação."), true);
  assertEquals(testEngineerMemories[1].includes("Validar autenticação e rejeição de sessão inválida."), true);
  assertEquals(result.taskId, TASK_ID);
  assertEquals(result.headSha, HEAD_SHA);
  assertEquals(result.ksBtDispatch.taskId, TASK_ID);
  assertEquals(result.ksBtDispatch.repository, REPOSITORY);
  assertEquals(result.ksBtDispatch.headSha, HEAD_SHA);
  assertEquals(result.ksBtDispatch.dispatchState, "prepared_not_enqueued");
  assertEquals(result.ksBtDispatch.execution, "not_started");
  assertEquals(result.ksBtDispatch.blocker, "KS_BT_DURABLE_QUEUE_NOT_PROVISIONED");
  assertEquals(result.ksBtDispatch.planDigest.length, 64);
});

Deno.test("interrupção incerta do motor do Programmer bloqueia fallback e impede avanço do Test Engineer", async () => {
  let nemotronCalls = 0;
  let testEngineerCalls = 0;
  const openai: IntelligenceEngine = {
    id: "openai",
    async generate() {
      throw new ProviderOutcomeUncertainError("Resposta OpenAI perdida após envio.");
    },
  };
  const nemotron: IntelligenceEngine = {
    id: "nemotron",
    async generate() {
      nemotronCalls++;
      return {
        text: JSON.stringify({
          summary: "Proposta indevida após resultado incerto.",
          patches: [{ path: "src/auth.ts", expectedSha: FILE_SHA, proposedContent: "safe" }],
        }),
        engine: "nemotron",
        model: "must-not-run",
      };
    },
  };

  await assertRejects(() => runStingerNativeAgentWorkflow({
    taskId: TASK_ID,
    userId: USER_ID,
    project: REPOSITORY,
    headSha: HEAD_SHA,
    paths: PATHS,
    request: "Corrigir autenticação.",
    memory: { async save() {} },
    runProgrammer: invocation => runNativeAgent({
      ...invocation,
      engines: { openai, nemotron },
      programmerTools: {
        async readRepositoryFile(_repository, _ref, path) {
          return { path, sha: FILE_SHA, content: "safe source" };
        },
        async proposePatch() {
          return { status: "awaiting_owner_approval", writePerformed: false };
        },
      },
    }),
    runTestEngineer: async () => {
      testEngineerCalls++;
      throw new Error("Test Engineer must not run after uncertain Programmer outcome.");
    },
  }), ProviderOutcomeUncertainError);

  assertEquals(nemotronCalls, 0);
  assertEquals(testEngineerCalls, 0);
});


Deno.test("falha ao persistir memória interrompe a coordenação antes do próximo agente", async () => {
  let testEngineerCalls = 0;
  const programmerResult = {
    agentId: "ksi-programmer",
    engine: "openai",
    model: "deterministic-test-engine",
    text: JSON.stringify({ summary: "Proposta segura.", patches: [{ path: "src/auth.ts", expectedSha: FILE_SHA, proposedContent: "safe" }] }),
    memoryUsed: 0,
    fallbackUsed: false,
    repositoryFilesRead: 1,
    memorySaved: false,
    patchProposals: [{
      path: "src/auth.ts",
      baseSha: FILE_SHA,
      proposedContent: "safe",
      status: "awaiting_owner_approval",
      writePerformed: false,
    }],
    testPlan: null,
    testExecution: null,
  };

  await assertRejects(() => runStingerNativeAgentWorkflow({
    taskId: TASK_ID,
    userId: USER_ID,
    project: REPOSITORY,
    headSha: HEAD_SHA,
    paths: PATHS,
    request: "Validar persistência da memória.",
    memory: {
      async save() {
        throw new Error("persistent memory unavailable");
      },
    },
    runProgrammer: async () => programmerResult,
    runTestEngineer: async () => {
      testEngineerCalls++;
      throw new Error("Test Engineer must not run after memory persistence fails.");
    },
  }), Error, "persistent memory unavailable");

  assertEquals(testEngineerCalls, 0);
});


Deno.test("memória indisponível é detectada antes de qualquer chamada aos motores", async () => {
  let agentCalls = 0;
  await assertRejects(() => runStingerNativeAgentWorkflow({
    taskId: TASK_ID,
    userId: USER_ID,
    project: REPOSITORY,
    headSha: HEAD_SHA,
    paths: PATHS,
    request: "Validar preflight de memória.",
    memory: undefined as never,
    runProgrammer: async () => {
      agentCalls++;
      throw new Error("No model call is allowed when memory is unavailable.");
    },
    runTestEngineer: async () => {
      agentCalls++;
      throw new Error("No model call is allowed when memory is unavailable.");
    },
  }), Error, "persistência de memória");

  assertEquals(agentCalls, 0);
});
