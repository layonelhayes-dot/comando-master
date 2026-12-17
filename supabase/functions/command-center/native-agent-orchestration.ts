import { containsPotentialCredential } from "./native-agent-security.ts";
import type { AgentMemory, AgentRunResult, IntelligenceAgentId, IntelligenceTaskKind } from "./native-intelligence.ts";
import { parseTestEngineerPlan, type TestEngineerPlan } from "./test-engineer-tools.ts";

export type NativeAgentInvocation = Readonly<{
  agentId: IntelligenceAgentId;
  taskKind: IntelligenceTaskKind;
  prompt: string;
  context: string;
  taskId: string;
  userId: string;
  project: string;
  repositoryRef: string;
  repositoryHeadSha: string;
  repositoryPaths: readonly string[];
  executeTests: false;
}>;

export type NativeAgentRunner = (input: NativeAgentInvocation) => Promise<AgentRunResult>;

export type StingerNativeAgentWorkflowResult = Readonly<{
  taskId: string;
  repository: string;
  headSha: string;
  status: "agents_completed";
  programmer: AgentRunResult;
  testEngineer: AgentRunResult;
  testExecutionStatus: "not_requested";
  ksBtDispatch: KsBtPlanDispatchEnvelope;
}>;

export type KsBtPlanDispatchEnvelope = Readonly<{
  version: 1;
  jobId: string;
  taskId: string;
  userId: string;
  repository: string;
  headSha: string;
  planDigest: string;
  testPlan: TestEngineerPlan;
  dispatchState: "prepared_not_enqueued";
  blocker: "KS_BT_DURABLE_QUEUE_NOT_PROVISIONED";
  execution: "not_started";
}>;

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const SHA = /^[0-9a-f]{40}$/i;
const REPOSITORY = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

/** Native agents stay dormant until both capability activation and cost consent are explicit. */
export function isNativeAgentIntegrationEnabled(config: {
  enabled?: string;
  costApproved?: string;
}): boolean {
  return config.enabled === "true" && config.costApproved === "true";
}

function validateInput(input: {
  taskId: string;
  userId: string;
  project: string;
  headSha: string;
  paths: readonly string[];
  request: string;
  context?: string;
}): void {
  if (!UUID.test(input.taskId) || !UUID.test(input.userId)) {
    throw new Error("A integração KNIA exige IDs persistentes válidos de tarefa e usuário.");
  }
  const parts = input.project.split("/");
  if (!REPOSITORY.test(input.project) || parts.some(part => part === "." || part === "..")) {
    throw new Error("A integração KNIA recebeu um repositório inválido.");
  }
  if (!SHA.test(input.headSha)) throw new Error("A integração KNIA exige um SHA imutável de 40 caracteres.");
  if (!Array.isArray(input.paths) || input.paths.length < 1 || input.paths.length > 20 ||
      input.paths.some(path => typeof path !== "string" || !path.trim() || path.length > 240 ||
        path.startsWith("/") || path.includes("\\") ||
        path.split("/").some(segment => !segment || segment === "." || segment === "..")) ||
      new Set(input.paths.map(path => path.normalize("NFC").toLowerCase())).size !== input.paths.length) {
    throw new Error("A integração KNIA recebeu caminhos inválidos, duplicados ou fora do limite.");
  }
  if (typeof input.request !== "string" || input.request.trim().length < 3 || input.request.length > 8_000) {
    throw new Error("A solicitação da integração KNIA está vazia ou excede o limite.");
  }
  if (input.context !== undefined &&
      (typeof input.context !== "string" || input.context.length > 24_000)) {
    throw new Error("O contexto da integração KNIA excede o limite permitido.");
  }
  if (containsPotentialCredential(input.request) || containsPotentialCredential(input.context ?? "")) {
    throw new Error("A solicitação contém possível credencial e foi bloqueada antes de acionar os agentes.");
  }
}

function extractProgrammerSummary(result: AgentRunResult): string {
  let parsed: unknown;
  try { parsed = JSON.parse(result.text); } catch {
    throw new Error("O KSI Programmer não retornou um resumo estruturado para o Test Engineer.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("A resposta do KSI Programmer não possui estrutura válida.");
  }
  const summary = (parsed as Record<string, unknown>).summary;
  if (typeof summary !== "string" || !summary.trim() || summary.length > 4_000 || containsPotentialCredential(summary)) {
    throw new Error("O resumo do KSI Programmer está ausente ou excede o limite.");
  }
  return summary.trim();
}

function validateProgrammerResult(result: AgentRunResult, allowedPaths: readonly string[]): void {
  if (!result || result.agentId !== "ksi-programmer" || containsPotentialCredential(result.text) || !Array.isArray(result.patchProposals) ||
      result.patchProposals.length < 1 || result.patchProposals.length > 5) {
    throw new Error("O resultado do KSI Programmer não contém propostas válidas.");
  }
  for (const proposal of result.patchProposals) {
    if (!proposal || typeof proposal !== "object") {
      throw new Error("O KSI Programmer retornou uma proposta inválida.");
    }
    const patch = proposal as Record<string, unknown>;
    if (typeof patch.path !== "string" || !allowedPaths.includes(patch.path) ||
        typeof patch.baseSha !== "string" || !SHA.test(patch.baseSha) ||
        typeof patch.proposedContent !== "string" || patch.proposedContent.length > 50_000 || containsPotentialCredential(patch.proposedContent) ||
        patch.status !== "awaiting_owner_approval" || patch.writePerformed !== false) {
      throw new Error("O KSI Programmer retornou uma proposta fora do escopo, sem SHA válido ou que sugere escrita.");
    }
  }
}

function validateTestEngineerResult(result: AgentRunResult): TestEngineerPlan {
  const plan = result?.testPlan;
  if (!result || result.agentId !== "ksi-test-engineer" || containsPotentialCredential(result.text) || !plan || result.testExecution !== null) {
    throw new Error("O KSI Test Engineer precisa retornar um plano válido, sem alegar execução de testes.");
  }
  return parseTestEngineerPlan(JSON.stringify(plan));
}

/**
 * Creates the immutable handoff envelope consumed by the future durable KS-BT queue.
 * This is deliberately not an enqueue operation: without a provisioned KS-BT service,
 * the envelope remains attached to the STINGER checkpoint and cannot claim execution.
 */
export async function prepareKsBtPlanDispatch(input: {
  taskId: string;
  userId: string;
  repository: string;
  headSha: string;
  testPlan: TestEngineerPlan;
}): Promise<KsBtPlanDispatchEnvelope> {
  if (!UUID.test(input.taskId) || !UUID.test(input.userId) ||
      !REPOSITORY.test(input.repository) ||
      input.repository.split("/").some(part => part === "." || part === "..") ||
      !SHA.test(input.headSha)) {
    throw new Error("O encaminhamento KS-BT exige tarefa, proprietário, repositório e SHA imutáveis válidos.");
  }
  const testPlan = parseTestEngineerPlan(JSON.stringify(input.testPlan));
  const payload = {
    version: 1 as const,
    jobId: input.taskId,
    taskId: input.taskId,
    userId: input.userId,
    repository: input.repository,
    headSha: input.headSha,
    testPlan,
  };
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  const planDigest = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return Object.freeze({
    ...payload,
    planDigest,
    dispatchState: "prepared_not_enqueued" as const,
    blocker: "KS_BT_DURABLE_QUEUE_NOT_PROVISIONED" as const,
    execution: "not_started" as const,
  });
}

export async function runStingerNativeAgentWorkflow(input: {
  taskId: string;
  userId: string;
  project: string;
  headSha: string;
  paths: readonly string[];
  request: string;
  context?: string;
  memory: Pick<AgentMemory, "save">;
  runProgrammer: NativeAgentRunner;
  runTestEngineer: NativeAgentRunner;
}): Promise<StingerNativeAgentWorkflowResult> {
  validateInput(input);
  if (typeof input.runProgrammer !== "function" || typeof input.runTestEngineer !== "function") {
    throw new Error("Os executores dos agentes KNIA não estão disponíveis.");
  }
  if (!input.memory || typeof input.memory.save !== "function") {
    throw new Error("A persistência de memória dos agentes KNIA não está disponível.");
  }

  const shared = {
    taskId: input.taskId,
    userId: input.userId,
    project: input.project,
    repositoryRef: input.headSha,
    repositoryHeadSha: input.headSha,
    executeTests: false as const,
  };
  const programmer = await input.runProgrammer({
    ...shared,
    agentId: "ksi-programmer",
    taskKind: "implementation",
    prompt: input.request,
    context: (input.context ?? "").slice(0, 2_000),
    repositoryPaths: input.paths.slice(0, 5),
  });
  validateProgrammerResult(programmer, input.paths.slice(0, 5));
  const summary = extractProgrammerSummary(programmer);
  await input.memory.save(
    "ksi-programmer",
    input.userId,
    input.project,
    ("STINGER task " + input.taskId + ": " + summary).slice(0, 2_000),
  );
  const programmerWithMemory = Object.freeze({ ...programmer, memorySaved: true });

  const testEngineer = await input.runTestEngineer({
    ...shared,
    agentId: "ksi-test-engineer",
    taskKind: "testing",
    prompt: "Elabore um plano de validação para a solicitação e para a proposta do KSI Programmer. Diferencie testes positivos, negativos, regressão, limites e segurança. Não declare testes executados.",
    context: [
      "SOLICITAÇÃO ORIGINAL:\n" + input.request,
      "RESUMO DA PROPOSTA DO PROGRAMMER:\n" + summary,
      "ARQUIVOS PROPOSTOS E TRECHOS DA IMPLEMENTAÇÃO:\n" + programmer.patchProposals.map(proposal => {
        const patch = proposal as Record<string, unknown>;
        return "ARQUIVO: " + String(patch.path ?? "") + "\n" +
          "BASE SHA: " + String(patch.baseSha ?? "") + "\n" +
          "CONTEÚDO PROPOSTO (trecho):\n" + String(patch.proposedContent ?? "").slice(0, 1_500);
      }).join("\n\n"),
      input.context ? "CONTEXTO ORIGINAL:\n" + input.context.slice(0, 6_000) : "",
    ].filter(Boolean).join("\n\n").slice(0, 8_000),
    repositoryPaths: input.paths.slice(0, 20),
  });
  const testPlan = validateTestEngineerResult(testEngineer);
  await input.memory.save(
    "ksi-test-engineer",
    input.userId,
    input.project,
    ("STINGER task " + input.taskId + ": " + testPlan.summary).slice(0, 2_000),
  );
  const testEngineerWithMemory = Object.freeze({ ...testEngineer, memorySaved: true });
  const ksBtDispatch = await prepareKsBtPlanDispatch({
    taskId: input.taskId,
    userId: input.userId,
    repository: input.project,
    headSha: input.headSha,
    testPlan,
  });

  return Object.freeze({
    taskId: input.taskId,
    repository: input.project,
    headSha: input.headSha,
    status: "agents_completed" as const,
    programmer: programmerWithMemory,
    testEngineer: testEngineerWithMemory,
    testExecutionStatus: "not_requested" as const,
    ksBtDispatch,
  });
}
