import type { AgentRunResult, IntelligenceAgentId, IntelligenceTaskKind } from "./native-intelligence.ts";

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
  if (typeof summary !== "string" || !summary.trim() || summary.length > 4_000) {
    throw new Error("O resumo do KSI Programmer está ausente ou excede o limite.");
  }
  return summary.trim();
}

function validateProgrammerResult(result: AgentRunResult, allowedPaths: readonly string[]): void {
  if (!result || result.agentId !== "ksi-programmer" || !Array.isArray(result.patchProposals) ||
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
        typeof patch.proposedContent !== "string" || patch.proposedContent.length > 50_000 ||
        patch.status !== "awaiting_owner_approval" || patch.writePerformed !== false) {
      throw new Error("O KSI Programmer retornou uma proposta fora do escopo, sem SHA válido ou que sugere escrita.");
    }
  }
}

function validateTestEngineerResult(result: AgentRunResult): void {
  const plan = result?.testPlan;
  if (!result || result.agentId !== "ksi-test-engineer" || !plan ||
      typeof plan.summary !== "string" || !plan.summary.trim() ||
      !Array.isArray(plan.testCases) || plan.testCases.length < 1 || plan.testCases.length > 20 ||
      result.testExecution !== null) {
    throw new Error("O KSI Test Engineer precisa retornar um plano válido, sem alegar execução de testes.");
  }
}

export async function runStingerNativeAgentWorkflow(input: {
  taskId: string;
  userId: string;
  project: string;
  headSha: string;
  paths: readonly string[];
  request: string;
  context?: string;
  runProgrammer: NativeAgentRunner;
  runTestEngineer: NativeAgentRunner;
}): Promise<StingerNativeAgentWorkflowResult> {
  validateInput(input);
  if (typeof input.runProgrammer !== "function" || typeof input.runTestEngineer !== "function") {
    throw new Error("Os executores dos agentes KNIA não estão disponíveis.");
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
  validateTestEngineerResult(testEngineer);

  return Object.freeze({
    taskId: input.taskId,
    repository: input.project,
    headSha: input.headSha,
    status: "agents_completed" as const,
    programmer,
    testEngineer,
    testExecutionStatus: "not_requested" as const,
  });
}
