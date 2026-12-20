import { supabase } from "@/integrations/supabase/client";
import { redactSensitiveValues } from "@/lib/secret-redaction";
import { getCommandCenterFailure } from "@/lib/stinger-response-guard";
import { createStingerOperation, transitionStingerOperation, type StingerOperation } from "@/lib/stinger-operation-state";
import { requiresProviderCostConsent } from "@/lib/stinger-cost-consent";
import type { KsiUsageEvent } from "@/lib/ks-ts-costs";
import { invokeSpecialistThroughRuntime } from "@/lib/specialists/runtime";
import type { AiProviderId, CollaborationMode, CollaborationComponent } from "@/lib/specialists/multi-ai-teams";

type Project = string;

type RequestData = {
  project: Project;
  request: string;
  context?: string;
  branch?: string;
  accessKey?: string;
  confirmedCritical?: boolean;
  approvalId?: string;
};


export const STINGER_OPERATION_EVENT = "ksi:stinger-operation";
export const STINGER_USAGE_EVENT = "ksi:stinger-usage";

export type KsiUsageUpdate = Readonly<{
  taskId: string;
  status: "running" | "completed" | "failed";
  events: KsiUsageEvent[];
}>;

function publishKsiUsageUpdate(update: KsiUsageUpdate): void {
  if (typeof window === "undefined" || typeof CustomEvent === "undefined") return;
  window.dispatchEvent(new CustomEvent<KsiUsageUpdate>(STINGER_USAGE_EVENT, { detail: update }));
}

function publishStingerOperation(operation: StingerOperation): void {
  if (typeof window === "undefined" || typeof CustomEvent === "undefined") return;
  window.dispatchEvent(new CustomEvent<StingerOperation>(STINGER_OPERATION_EVENT, { detail: operation }));
}

async function invokeCommandCenter<T>(body: Record<string, unknown>): Promise<T> {
  let requestBody = body;
  let usagePollActive = false;
  let usagePollTaskId: string | null = null;
  let latestTaskUsage: KsiUsageEvent[] = [];
  const action = typeof body.action === "string" ? body.action : "";
  if (requiresProviderCostConsent(action) && body.confirmedCritical !== true) {
    const consentMessage = "Esta operação pode consumir créditos ou quota de um provedor externo. Deseja continuar?";
    const approved = typeof window !== "undefined" && typeof window.confirm === "function"
      && window.confirm(consentMessage);
    if (!approved) throw new Error("Operação cancelada: autorização de consumo externo não concedida.");
    requestBody = { ...body, confirmedCritical: true };
  }
  let operation = createStingerOperation({
    id: crypto.randomUUID(),
    kind: typeof body.action === "string" ? body.action : "command",
    now: new Date().toISOString(),
  });
  publishStingerOperation(operation);
  try {
    operation = transitionStingerOperation(operation, "executing", new Date().toISOString());
    publishStingerOperation(operation);
    const { data, error } = await supabase.functions.invoke("command-center", { body: requestBody });
    if (error) {
      let detail = data && typeof data === "object" && "error" in data
        ? String((data as {error: unknown}).error)
        : "";
      // Supabase FunctionsHttpError stores the server response in error.context.
      const context = (error as typeof error & { context?: Response }).context;
      if (!detail && context && typeof context.clone === "function") {
        try {
          const payload = await context.clone().json() as { error?: unknown; message?: unknown };
          detail = String(payload?.error ?? payload?.message ?? "");
        } catch {
          try { detail = (await context.clone().text()).slice(0, 600); } catch { /* Keep SDK message. */ }
        }
      }
      throw new Error(redactSensitiveValues(detail || error.message || "Não foi possível acessar a Edge Function do Supabase."));
    }
    let responseData: unknown = data;
    if (action === "execute" && data && typeof data === "object" && (data as { queued?: unknown }).queued === true) {
      const taskId = (data as { taskId?: unknown }).taskId;
      if (typeof taskId !== "string" || !/^[0-9a-f-]{36}$/i.test(taskId)) throw new Error("O servidor enfileirou a execução sem retornar um identificador válido de tarefa.");
      const deadline = Date.now() + 15 * 60_000;
      let taskFinished = false;
      usagePollTaskId = taskId;
      usagePollActive = true;
      publishKsiUsageUpdate({ taskId, status: "running", events: [] });
      if (typeof window !== "undefined") {
        void (async () => {
          while (usagePollActive) {
            try {
              const { data: usageData, error: usageError } = await supabase.functions.invoke("command-center", {
                body: { action: "multi-ai-task-usage", taskId },
              });
              if (usagePollActive && !usageError && usageData && typeof usageData === "object" && Array.isArray((usageData as { events?: unknown }).events)) {
                latestTaskUsage = (usageData as { events: KsiUsageEvent[] }).events;
                publishKsiUsageUpdate({ taskId, status: "running", events: latestTaskUsage });
              }
            } catch {
              // Usage monitoring is read-only and must never interrupt execution.
            }
            if (usagePollActive) await new Promise(resolve => window.setTimeout(resolve, 2500));
          }
        })();
      }
      while (Date.now() < deadline && !taskFinished) {
        await new Promise(resolve => setTimeout(resolve, 2500));
        const statusResult = await supabase.functions.invoke("command-center", { body: { action: "task-status", taskId } });
        if (statusResult.error) throw new Error(redactSensitiveValues(getCommandCenterFailure(statusResult.data) || statusResult.error.message || "Não foi possível consultar o worker STINGER."));
        const statusFailure = getCommandCenterFailure(statusResult.data);
        if (statusFailure) throw new Error(redactSensitiveValues(statusFailure));
        const task = statusResult.data && typeof statusResult.data === "object" ? (statusResult.data as { task?: Record<string, unknown> }).task : null;
        if (!task || typeof task.state !== "string") throw new Error("O worker STINGER retornou um estado de tarefa inválido.");
        if (task.state === "failed" || task.state === "cancelled") {
          const evidence = task.evidence && typeof task.evidence === "object" ? task.evidence as Record<string, unknown> : {};
          throw new Error(evidence.reviewRequired === true ? "A tarefa STINGER falhou e foi marcada para revisão. Não repita a execução sem conferir possíveis efeitos externos." : "A tarefa STINGER terminou sem sucesso. Consulte o histórico para ver os detalhes.");
        }
        if (task.state === "completed") {
          const evidence = task.evidence && typeof task.evidence === "object" ? task.evidence as Record<string, unknown> : {};
          if (typeof evidence.commitSha !== "string" || typeof evidence.pullRequestUrl !== "string" || typeof evidence.pullRequestNumber !== "number" || !Array.isArray(evidence.changedFiles)) throw new Error("A tarefa foi finalizada, mas as evidências de resultado estão incompletas. Consulte o histórico.");
          responseData = { success: true, summary: typeof evidence.summary === "string" ? evidence.summary : "Proposta criada pelo STINGER.", analysis: typeof evidence.analysis === "string" ? evidence.analysis : "", changedFiles: evidence.changedFiles.filter((item): item is string => typeof item === "string"), commitSha: evidence.commitSha, pullRequestUrl: evidence.pullRequestUrl, pullRequestNumber: evidence.pullRequestNumber, note: typeof evidence.note === "string" ? evidence.note : "Pull Request criada pelo worker STINGER.", taskId };
          taskFinished = true;
        }
      }
      if (!taskFinished) throw new Error("A tarefa STINGER continua em processamento. ID: " + taskId + ". Consulte o histórico; não envie uma segunda execução.");
      const finalUsageResult = await supabase.functions.invoke("command-center", { body: { action: "multi-ai-task-usage", taskId } });
      if (!finalUsageResult.error && finalUsageResult.data && typeof finalUsageResult.data === "object" && Array.isArray((finalUsageResult.data as { events?: unknown }).events)) {
        latestTaskUsage = (finalUsageResult.data as { events: KsiUsageEvent[] }).events;
      }
      usagePollActive = false;
      publishKsiUsageUpdate({ taskId, status: "completed", events: latestTaskUsage });
    }
    const responseFailure = getCommandCenterFailure(responseData);
    if (responseFailure) throw new Error(redactSensitiveValues(responseFailure));
    operation = transitionStingerOperation(operation, "validating", new Date().toISOString());
    publishStingerOperation(operation);
    operation = transitionStingerOperation(operation, "completed", new Date().toISOString());
    publishStingerOperation(operation);
    return responseData as T;
  } catch (error) {
    usagePollActive = false;
    if (usagePollTaskId) publishKsiUsageUpdate({ taskId: usagePollTaskId, status: "failed", events: latestTaskUsage });
    const safeMessage = error instanceof Error ? redactSensitiveValues(error.message).slice(0, 500) : "Falha desconhecida na operação.";
    if (!["completed", "failed", "cancelled"].includes(operation.stage)) {
      operation = transitionStingerOperation(operation, "failed", new Date().toISOString(), safeMessage);
      publishStingerOperation(operation);
    }
    throw error;
  }
}

export type GitHubRepository = { name:string; fullName:string; private:boolean; description:string; defaultBranch:string; updatedAt:string; url:string };
export type GitHubFile = { path:string; sha:string; type:string; size?:number };
export type GitHubFileContent = { path:string; content:string; truncated:boolean; sha:string };

export async function createGitHubRepository(input: {
  name: string;
  description?: string;
  private?: boolean;
  autoInit?: boolean;
  gitignoreTemplate?: string;
  confirmedCritical: true;
}): Promise<{success:boolean;repository:{name:string;fullName:string;private:boolean;description:string;defaultBranch:string;url:string;createdAt:string};message:string}> {
  return invokeCommandCenter({action:"github-create-repository",...input});
}

export async function listGitHubRepositories(): Promise<{repositories:GitHubRepository[]}> {
  return invokeCommandCenter({action:"github-repositories"});
}
export async function listGitHubTree(project:string, branch?:string): Promise<{repository:string;branch:string;headSha:string;files:GitHubFile[]}> {
  return invokeCommandCenter({action:"github-tree",project,...(branch ? {branch} : {})});
}
export async function readGitHubFile(project:string,path:string,branch?:string): Promise<GitHubFileContent> {
  return invokeCommandCenter({action:"github-file",project,path,...(branch ? {branch} : {})});
}
export async function readGitHubFiles(project:string,paths:string[],branch:string,headSha:string): Promise<{
  repository:string;branch:string;headSha:string;files:GitHubFileContent[];
}> {
  return invokeCommandCenter({action:"github-files",project,paths,branch,headSha});
}
export async function listGitHubWorkflows(project:string): Promise<{workflows:Array<{id:number;name:string;path:string;state:string;html_url:string}>}> {
  return invokeCommandCenter({action:"github-workflows",project});
}
export async function dispatchGitHubWorkflow(project:string,workflowId:number,inputs:Record<string,string> = {},ref?:string,confirmedCritical = false): Promise<{success:boolean;branch:string;message:string;inputs?:string[]}> {
  return invokeCommandCenter({action:"github-dispatch",project,workflowId,inputs,ref,confirmedCritical});
}
export async function listGitHubRuns(project:string): Promise<{runs:Array<{id:number;name:string;display_title:string;status:string;conclusion:string|null;html_url:string;created_at:string;head_branch:string}>}> {
  return invokeCommandCenter({action:"github-runs",project});
}

export type GitHubPullRequestChecks = {
  pullRequestNumber:number; url:string; state:string; branch:string; base:string; headSha:string; mergeable:boolean|null;
  checkRuns:Array<{name:string;status:string;conclusion:string|null;url:string}>;
  status:string; statuses:Array<{name:string;state:string;url:string|null;description:string|null}>;
  annotations:Array<{check:string;path:string;line:number|null;level:string;message:string}>;
  diagnostics:Array<{check:string;job:string;message:string}>;
};
export async function getGitHubPullRequestChecks(project:string,pullRequestNumber:number):Promise<GitHubPullRequestChecks> {
  return invokeCommandCenter({action:"github-pr-checks",project,pullRequestNumber});
}
export async function repairGitHubPullRequest(project:string,pullRequestNumber:number,confirmedCritical:true):Promise<{
  success:boolean;pullRequestNumber:number;url:string;branch:string;commitSha:string;summary:string;changedFiles:string[];note:string;
}> {
  return invokeCommandCenter({action:"repair-pr",project,pullRequestNumber,confirmedCritical});
}
export async function generateKsiNativeSpec(appName:string,request:string):Promise<{
  summary:string;limitations:string[];appSpec:string;screenCount:number;taskId?:string;
}> {
  const taskId = crypto.randomUUID();
  publishKsiUsageUpdate({ taskId, status: "running", events: [] });
  try {
    const result = await invokeCommandCenter<{summary:string;limitations:string[];appSpec:string;screenCount:number;taskId?:string}>({
      action:"ks-c-generate-spec",appName,request,taskId,
    });
    const { data, error } = await supabase.functions.invoke("command-center", {
      body: { action: "multi-ai-task-usage", taskId },
    });
    const events = !error && data && typeof data === "object" && Array.isArray((data as { events?: unknown }).events)
      ? (data as { events: KsiUsageEvent[] }).events
      : [];
    publishKsiUsageUpdate({ taskId, status: "completed", events });
    return result;
  } catch (error) {
    publishKsiUsageUpdate({ taskId, status: "failed", events: [] });
    throw error;
  }
}

/** Lista projetos Vercel por meio do token privado do usuário. */
export async function listVercelProjects(project:string):Promise<{projects:Array<{id:string;name:string;framework:string;updatedAt:number|null}>}> {
  return invokeCommandCenter({action:"vercel-projects",project});
}
/** Lista serviços Render por meio do token privado do usuário. */
export async function listRenderServices(project:string):Promise<{services:Array<{id:string;name:string;type:string}>}> {
  return invokeCommandCenter({action:"render-services",project});
}
/** Pesquisa na web e retorna fontes HTTPS para o STINGER citar no chat. */
export async function searchStingerWeb(project:string,query:string):Promise<{results:Array<{title:string;url:string;snippet:string}>}> {
  return invokeCommandCenter({action:"web-search",project,query});
}
/** Gera uma imagem com a chave OpenAI protegida no cofre do usuário. */
export async function generateStingerImage(project:string,prompt:string):Promise<{imageDataUrl:string;model:string}> {
  return invokeCommandCenter({action:"generate-image",project,prompt});
}
export async function analyzeStingerImage(project:string,imageDataUrl:string,prompt:string):Promise<{analysis:string;model:string}> {
  return invokeCommandCenter({action:"analyze-image",project,imageDataUrl,prompt});
}
export async function editStingerImage(project:string,imageBase64:string,mimeType:string,prompt:string):Promise<{imageDataUrl:string;model:string}> {
  return invokeCommandCenter({action:"edit-image",project,imageBase64,mimeType,prompt});
}
export async function processStingerFile(project:string,operation:string,input:Record<string,unknown>):Promise<Record<string,unknown>> {
  return invokeCommandCenter({action:"file-process",project,operation,...input});
}
export async function planStingerBrowser(project:string,url:string,request:string,uploadFile?:{filename:string;mimeType:string;base64:string}):Promise<{task:{url:string;steps:Array<{action:string;selector?:string;value?:string;milliseconds?:number}>};requiresConfirmation:boolean}> {
  return invokeCommandCenter({action:"browser-plan",project,url,request,uploadFile});
}
export async function automateStingerBrowser(project:string,task:unknown,confirmedCritical:true):Promise<Record<string,unknown>> {
  return invokeCommandCenter({action:"browser-automate",project,task,confirmedCritical});
}

/** Conversa com o agente master STINGER; OpenAI é primário e Gemini é contingência. */
export async function converseWithStinger({ data }: { data: { message: string; context?: string; project?: string; accessKey?: string } }): Promise<{reply: string}> {
  return invokeCommandCenter<{reply: string}>({ action: "chat", ...data });
}

export type MultiAiMode = CollaborationMode;
export type MultiAiComponent = CollaborationComponent;
export type MultiAiResult = {
  taskId: string;
  team: string[];
  complete: boolean;
  persistenceStatus: "saved" | "unavailable";
  attempts: Array<{
    provider: string; phase: "independent" | "peer-review"; status: "succeeded" | "failed";
    errorCode?: string; durationMs: number;
    usage?: { inputTokens: number; outputTokens: number; totalTokens: number; estimatedCostUsdMicros?: number | null; costStatus?: "estimated" | "unconfigured" };
  }>;
  contributions: Record<string, string>;
  reviews: Record<string, string>;
  synthesisInput: string;
};

/** Invokes every provider in the exact user-selected roster or the saved default roster. */
export async function collaborateWithFixedTeam(input: {
  prompt: string;
  context?: string;
  mode?: MultiAiMode;
  component?: MultiAiComponent;
  /** Exact provider roster selected by the user; never reduced or substituted. */
  team?: AiProviderId[];
}): Promise<MultiAiResult> {
  const taskId = crypto.randomUUID();
  const request = { action: "multi-ai-collaborate", taskId, ...input };
  const execution = invokeCommandCenter<MultiAiResult>(request);
  let stopped = false;

  const pollUsage = async () => {
    while (!stopped) {
      try {
        const { data, error } = await supabase.functions.invoke("command-center", {
          body: { action: "multi-ai-task-usage", taskId },
        });
        if (!stopped && !error && data && typeof data === "object" && Array.isArray((data as { events?: unknown }).events)) {
          publishKsiUsageUpdate({
            taskId,
            status: "running",
            events: (data as { events: KsiUsageEvent[] }).events,
          });
        }
      } catch {
        // Usage polling is observational only and must never interrupt the task.
      }
      if (!stopped) await new Promise(resolve => window.setTimeout(resolve, 1200));
    }
  };

  if (typeof window !== "undefined") void pollUsage();
  try {
    const result = await execution;
    stopped = true;
    const occurredAt = new Date().toISOString();
    const events: KsiUsageEvent[] = result.attempts.map(attempt => ({
      taskId: result.taskId,
      component: input.component ?? input.mode ?? "stinger",
      provider: attempt.provider,
      phase: attempt.phase,
      status: attempt.status,
      durationMs: attempt.durationMs,
      inputTokens: attempt.usage?.inputTokens ?? null,
      outputTokens: attempt.usage?.outputTokens ?? null,
      totalTokens: attempt.usage?.totalTokens ?? null,
      estimatedCostUsdMicros: attempt.usage?.estimatedCostUsdMicros ?? null,
      costStatus: attempt.usage?.costStatus ?? "unavailable",
      errorCode: attempt.errorCode ?? null,
      occurredAt,
    }));
    publishKsiUsageUpdate({ taskId, status: "completed", events });
    return result;
  } catch (error) {
    stopped = true;
    publishKsiUsageUpdate({ taskId, status: "failed", events: [] });
    throw error;
  } finally {
    stopped = true;
  }
}

export async function listKsiUsageHistory(since: string): Promise<{
  events: KsiUsageEvent[];
  persistenceStatus: "saved" | "unavailable";
  truncated?: boolean;
}> {
  if (!Number.isFinite(Date.parse(since))) throw new Error("A data inicial do relatório de custos é inválida.");
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "multi-ai-usage-history", since },
  });
  if (error) {
    throw new Error(redactSensitiveValues(getCommandCenterFailure(data) || error.message || "Não foi possível consultar os custos registrados no KS-Ts."));
  }
  if (!data || typeof data !== "object" || !Array.isArray((data as { events?: unknown }).events)) {
    return { events: [], persistenceStatus: "unavailable" };
  }
  return data as { events: KsiUsageEvent[]; persistenceStatus: "saved" | "unavailable"; truncated?: boolean };
}

export type MultiAiHistoryEvent = {
  taskId: string;
  component: string;
  provider: string;
  phase: "independent" | "peer-review";
  status: "succeeded" | "failed";
  durationMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsdMicros: number | null;
  costStatus: "estimated" | "unconfigured" | "unavailable";
  errorCode: string | null;
  occurredAt: string;
};

export async function listMultiAiHistory(component: MultiAiComponent, limit = 30): Promise<{
  events: MultiAiHistoryEvent[];
  persistenceStatus: "saved" | "unavailable";
}> {
  return invokeCommandCenter({ action: "multi-ai-history", component, limit });
}

/** Reads a bounded, immutable repository snapshot for a fixed-team analysis. */
export async function getRepositoryContext(input: {
  project: string;
  request: string;
  branch?: string;
}): Promise<{
  repository: string;
  branch: string;
  headSha: string;
  candidateCount: number;
  readCount: number;
  truncated: boolean;
  unreadable: string[];
  context: string;
}> {
  return invokeCommandCenter({
    action: "repository-context",
    ...input,
  });
}

/** Conversa com o agente ChatGPT por meio da Edge Function autenticada. */
export async function converseWithChatGPT({ data }: { data: { message: string; context?: string; project?: string; accessKey?: string } }): Promise<{reply: string}> {
  return invokeCommandCenter<{reply: string}>({ action: "chat-openai", ...data });
}

/** As operações sensíveis são executadas no Supabase, nunca dentro do APK. */
export async function analyzeProjectIdea({ data }: { data: RequestData }): Promise<{report: string}> {
  return invokeCommandCenter<{report: string}>({ action: "analyze", ...data });
}

export async function requestStingerOperationApproval(input: {
  project: string;
  request: string;
  context?: string;
  branch?: string;
  confirmedCritical: true;
}): Promise<{ approvalId: string; expiresAt: string; headSha: string; branch: string }> {
  return invokeCommandCenter({ action: "operation-approval-issue", ...input });
}

export async function executeProjectChanges({ data }: { data: RequestData }): Promise<{
  success: boolean;
  summary: string;
  analysis: string;
  changedFiles: string[];
  commitSha: string;
  pullRequestUrl: string;
  pullRequestNumber: number;
  note: string;
}> {
  return invokeCommandCenter({ action: "execute", ...data });
}

export type StingerTaskHistoryItem = {
  id: string;
  project: string;
  title: string;
  state: "queued" | "planning" | "awaiting_confirmation" | "running" | "checkpointed" | "retry_wait" | "completed" | "failed" | "cancelled";
  step: string;
  attempts: number;
  max_attempts: number;
  created_at: string;
  updated_at: string;
  lease_until: string | null;
  leaseExpired: boolean;
  checkpoint: unknown;
  evidence: unknown;
};

export async function listStingerTaskHistory(limit = 10): Promise<{ tasks: StingerTaskHistoryItem[] }> {
  return invokeCommandCenter({ action: "task-history", limit });
}

export async function listDailyAuditAlerts(project: string): Promise<{alerts: Array<{
  number: number;
  title: string;
  body: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  state: "open" | "closed";
}>}> {
  return invokeCommandCenter({ action: "alerts", project });
}


export async function listKsiOperationalEvents(limit = 500): Promise<{ events: Array<{
  id: string; component: string; operation: string; durationMs: number; success: boolean; occurredAt: string;
}> }> {
  return invokeCommandCenter({ action: "intelligence-events", limit });
}


/** Loads persisted, redacted operational events and analyzes them through KS-I locally. */
export async function buildKsiIntelligenceReport(limit = 500) {
  const { events } = await listKsiOperationalEvents(limit);
  return invokeSpecialistThroughRuntime({
    requestId: crypto.randomUUID(),
    component: "ks-i",
    operation: "report",
    input: { events },
    grantedPermissions: ["project:read"],
  });
}


/**
 * KS-I report path with its fixed ChatGPT/Gemini/Claude team.
 * The deterministic local report and read permission gate run before any
 * external provider is called. The collaboration output is advisory only.
 */
export async function buildKsiIntelligenceReportWithCollaboration(limit = 500, prompt = "Analise o relatório operacional do KS-I. Identifique padrões, gargalos, riscos, anomalias e recomendações fundamentadas. Diferencie evidência observada de hipótese e preserve divergências.", team?: AiProviderId[]) {
  const { events } = await listKsiOperationalEvents(limit);
  const specialist = await invokeSpecialistThroughRuntime({
    requestId: crypto.randomUUID(),
    component: "ks-i",
    operation: "report",
    input: { events },
    grantedPermissions: ["project:read"],
  });
  if (!specialist.ok) {
    return {
      specialist,
      collaboration: null,
      collaborationSkippedReason: "A operação local do KS-I foi rejeitada ou falhou; provedores externos não foram convocados.",
    } as const;
  }
  const collaboration = await collaborateWithFixedTeam({
    component: "ks-i",
    prompt,
    ...(team ? { team } : {}),
    context: JSON.stringify({ events, deterministicReport: specialist.data }).slice(0, 24_000),
  });
  return { specialist, collaboration } as const;
}
