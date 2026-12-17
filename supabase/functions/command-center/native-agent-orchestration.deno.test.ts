import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  isNativeAgentIntegrationEnabled,
  runStingerNativeAgentWorkflow,
  prepareKsBtPlanDispatch,
  type NativeAgentInvocation,
} from "./native-agent-orchestration.ts";
import type { AgentRunResult } from "./native-intelligence.ts";

const base = {
  taskId: "123e4567-e89b-42d3-a456-426614174001",
  userId: "123e4567-e89b-42d3-a456-426614174000",
  project: "layonelhayes-dot/comando-master",
  headSha: "a".repeat(40),
  paths: ["src/app.ts", "src/app.test.ts"],
  request: "Corrigir e validar o fluxo de autenticação.",
  memory: { async save() {} },
};

function agentResult(agentId: "ksi-programmer" | "ksi-test-engineer"): AgentRunResult {
  return {
    agentId,
    engine: "openai",
    model: "test-model",
    text: agentId === "ksi-programmer"
      ? JSON.stringify({ summary: "Corrigir validação de sessão.", patches: [{ path: "src/app.ts", expectedSha: "b".repeat(40), proposedContent: "safe" }] })
      : JSON.stringify({ summary: "Validar autenticação.", testCases: [{ id: "AUTH-001", category: "positive", target: "login válido", expected: "sessão ativa" }] }),
    memoryUsed: 0,
    fallbackUsed: false,
    repositoryFilesRead: agentId === "ksi-programmer" ? 1 : 2,
    memorySaved: false,
    patchProposals: agentId === "ksi-programmer"
      ? [{ path: "src/app.ts", baseSha: "b".repeat(40), proposedContent: "safe", status: "awaiting_owner_approval", writePerformed: false }]
      : [],
    testPlan: agentId === "ksi-test-engineer" ? { summary: "Validar autenticação.", testCases: [{ id: "AUTH-001", category: "positive", target: "login válido", expected: "sessão ativa" }] } as never : null,
    testExecution: null,
  };
}

Deno.test("não ativa agentes nativos sem consentimento explícito de custos", () => {
  assertEquals(isNativeAgentIntegrationEnabled({ enabled: "true" }), false);
  assertEquals(isNativeAgentIntegrationEnabled({ costApproved: "true" }), false);
  assertEquals(isNativeAgentIntegrationEnabled({ enabled: "false", costApproved: "true" }), false);
  assertEquals(isNativeAgentIntegrationEnabled({ enabled: "true", costApproved: "false" }), false);
  assertEquals(isNativeAgentIntegrationEnabled({ enabled: "true", costApproved: "true" }), true);
});

Deno.test("STINGER coordena Programmer antes do Test Engineer com mesmo task, repo e SHA", async () => {
  const order: string[] = [];
  const programmerInvocations: NativeAgentInvocation[] = [];
  const testInvocations: NativeAgentInvocation[] = [];
  const result = await runStingerNativeAgentWorkflow({
    ...base,
    runProgrammer: async input => {
      order.push(input.agentId);
      programmerInvocations.push(input);
      return agentResult("ksi-programmer");
    },
    runTestEngineer: async input => {
      order.push(input.agentId);
      testInvocations.push(input);
      return agentResult("ksi-test-engineer");
    },
  });
  assertEquals(order, ["ksi-programmer", "ksi-test-engineer"]);
  assertEquals(result.status, "agents_completed");
  assertEquals(result.testExecutionStatus, "not_requested");
  assertEquals(programmerInvocations[0]?.taskId, base.taskId);
  assertEquals(testInvocations[0]?.taskId, base.taskId);
  assertEquals(programmerInvocations[0]?.repositoryHeadSha, base.headSha);
  assertEquals(testInvocations[0]?.repositoryHeadSha, base.headSha);
  assertEquals(testInvocations[0]?.executeTests, false);
  assertEquals(testInvocations[0]?.context.includes("Corrigir validação de sessão."), true);
  assertEquals(testInvocations[0]?.context.includes("CONTEÚDO PROPOSTO"), true);
  assertEquals(testInvocations[0]?.context.includes("safe"), true);
  assertEquals(result.ksBtDispatch.jobId, base.taskId);
  assertEquals(result.ksBtDispatch.userId, base.userId);
  assertEquals(result.ksBtDispatch.repository, base.project);
  assertEquals(result.ksBtDispatch.headSha, base.headSha);
  assertEquals(result.ksBtDispatch.dispatchState, "prepared_not_enqueued");
  assertEquals(result.ksBtDispatch.blocker, "KS_BT_DURABLE_QUEUE_NOT_PROVISIONED");
  assertEquals(result.ksBtDispatch.execution, "not_started");
  assertEquals(result.ksBtDispatch.planDigest.length, 64);
  assertEquals(result.ksBtDispatch.testPlan.testCases.length, 1);
});

Deno.test("bloqueia IDs, repositórios e SHA inválidos antes de chamar agentes", async () => {
  let calls = 0;
  const runner = async () => { calls++; return agentResult("ksi-programmer"); };
  await assertRejects(() => runStingerNativeAgentWorkflow({
    ...base, taskId: "not-a-uuid", runProgrammer: runner, runTestEngineer: runner,
  }), Error, "IDs persistentes válidos");
  await assertRejects(() => runStingerNativeAgentWorkflow({
    ...base, project: "owner/../repo", runProgrammer: runner, runTestEngineer: runner,
  }), Error, "repositório inválido");
  await assertRejects(() => runStingerNativeAgentWorkflow({
    ...base, headSha: "latest", runProgrammer: runner, runTestEngineer: runner,
  }), Error, "SHA imutável");
  assertEquals(calls, 0);
});

Deno.test("bloqueia credenciais na solicitação antes de acionar qualquer agente", async () => {
  const token = String.fromCharCode(103, 105, 116, 104, 117, 98, 95, 112, 97, 116, 95) + "123456789012345678901234567890";
  let calls = 0;
  const runner = async () => { calls++; return agentResult("ksi-programmer"); };
  await assertRejects(() => runStingerNativeAgentWorkflow({
    ...base,
    request: "Revisar credencial: " + token,
    runProgrammer: runner,
    runTestEngineer: runner,
  }));
  assertEquals(calls, 0);
});

Deno.test("bloqueia credenciais no resumo e na proposta antes de chamar Test Engineer", async () => {
  const token = String.fromCharCode(65, 75, 73, 65) + "1234567890ABCDEF";
  let testCalls = 0;
  const unsafePatch = {
    ...agentResult("ksi-programmer"),
    patchProposals: [{ path: "src/app.ts", baseSha: "b".repeat(40), proposedContent: token, status: "awaiting_owner_approval", writePerformed: false }],
  };
  await assertRejects(() => runStingerNativeAgentWorkflow({
    ...base,
    runProgrammer: async () => unsafePatch,
    runTestEngineer: async () => { testCalls++; return agentResult("ksi-test-engineer"); },
  }));
  const unsafeSummary = {
    ...agentResult("ksi-programmer"),
    text: JSON.stringify({ summary: token, patches: [{ path: "src/app.ts", expectedSha: "b".repeat(40), proposedContent: "safe" }] }),
  };
  await assertRejects(() => runStingerNativeAgentWorkflow({
    ...base,
    runProgrammer: async () => unsafeSummary,
    runTestEngineer: async () => { testCalls++; return agentResult("ksi-test-engineer"); },
  }));
  assertEquals(testCalls, 0);
});

Deno.test("não aciona Test Engineer se Programmer não produzir proposta sem escrita", async () => {
  let testCalls = 0;
  await assertRejects(() => runStingerNativeAgentWorkflow({
    ...base,
    runProgrammer: async () => ({
      ...agentResult("ksi-programmer"),
      patchProposals: [{ path: "src/app.ts", baseSha: "b".repeat(40), proposedContent: "safe", status: "awaiting_owner_approval", writePerformed: true }],
    }),
    runTestEngineer: async () => { testCalls++; return agentResult("ksi-test-engineer"); },
  }), Error, "sugere escrita");
  assertEquals(testCalls, 0);
});

Deno.test("rejeita proposta do Programmer fora dos arquivos lidos ou sem SHA de blob", async () => {
  const invalidProposals = [
    { path: "src/unread.ts", baseSha: "b".repeat(40), proposedContent: "safe", status: "awaiting_owner_approval", writePerformed: false },
    { path: "src/app.ts", baseSha: "not-a-sha", proposedContent: "safe", status: "awaiting_owner_approval", writePerformed: false },
  ];
  for (const proposal of invalidProposals) {
    await assertRejects(() => runStingerNativeAgentWorkflow({
      ...base,
      runProgrammer: async () => ({ ...agentResult("ksi-programmer"), patchProposals: [proposal] }),
      runTestEngineer: async () => agentResult("ksi-test-engineer"),
    }), Error, "fora do escopo");
  }
});

Deno.test("rejeita resposta do Programmer sem resumo JSON", async () => {
  await assertRejects(() => runStingerNativeAgentWorkflow({
    ...base,
    runProgrammer: async () => ({ ...agentResult("ksi-programmer"), text: "texto livre" }),
    runTestEngineer: async () => agentResult("ksi-test-engineer"),
  }), Error, "resumo estruturado");
});

Deno.test("rejeita Test Engineer que alega execução ou não retorna plano", async () => {
  await assertRejects(() => runStingerNativeAgentWorkflow({
    ...base,
    runProgrammer: async () => agentResult("ksi-programmer"),
    runTestEngineer: async () => ({
      ...agentResult("ksi-test-engineer"),
      testExecution: { trust: "attested" } as never,
    }),
  }), Error, "sem alegar execução");
  await assertRejects(() => runStingerNativeAgentWorkflow({
    ...base,
    runProgrammer: async () => agentResult("ksi-programmer"),
    runTestEngineer: async () => ({ ...agentResult("ksi-test-engineer"), testPlan: null }),
  }), Error, "sem alegar execução");
});


Deno.test("KS-BT handoff digest is deterministic and bound to the exact test plan and revision", async () => {
  const testPlan = {
    summary: "Validar login.",
    testCases: [{ id: "AUTH-001", category: "positive" as const, target: "login válido", expected: "sessão criada" }],
  };
  const first = await prepareKsBtPlanDispatch({
    taskId: base.taskId, userId: base.userId, repository: base.project, headSha: base.headSha, testPlan,
  });
  const repeated = await prepareKsBtPlanDispatch({
    taskId: base.taskId, userId: base.userId, repository: base.project, headSha: base.headSha, testPlan,
  });
  const changedPlan = await prepareKsBtPlanDispatch({
    taskId: base.taskId, userId: base.userId, repository: base.project, headSha: base.headSha,
    testPlan: { ...testPlan, testCases: [{ ...testPlan.testCases[0], expected: "sessão criada e validada" }] },
  });
  assertEquals(first.planDigest, repeated.planDigest);
  if (first.planDigest === changedPlan.planDigest) throw new Error("A mudança do plano precisa invalidar o digest.");
  assertEquals(first.dispatchState, "prepared_not_enqueued");
  assertEquals(first.execution, "not_started");
});

Deno.test("KS-BT handoff is rejected when immutable task or revision identity is invalid", async () => {
  await assertRejects(() => prepareKsBtPlanDispatch({
    taskId: "not-a-uuid", userId: base.userId, repository: base.project, headSha: base.headSha,
    testPlan: { summary: "Plano", testCases: [{ id: "T-1", category: "positive", target: "alvo", expected: "resultado" }] },
  }), Error, "tarefa, proprietário, repositório e SHA");
});

Deno.test("failed Test Engineer execution never creates a KS-BT handoff envelope", async () => {
  let programmerCalls = 0;
  await assertRejects(() => runStingerNativeAgentWorkflow({
    ...base,
    runProgrammer: async () => { programmerCalls++; return agentResult("ksi-programmer"); },
    runTestEngineer: async () => { throw new Error("simulated Test Engineer interruption"); },
  }), Error, "simulated Test Engineer interruption");
  assertEquals(programmerCalls, 1);
});
