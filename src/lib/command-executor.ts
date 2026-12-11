import { supabase } from "@/integrations/supabase/client";
import { redactSensitiveValues } from "@/lib/secret-redaction";
import { getCommandCenterFailure } from "@/lib/stinger-response-guard";
import { createStingerOperation, transitionStingerOperation, type StingerOperation } from "@/lib/stinger-operation-state";
import { requiresProviderCostConsent } from "@/lib/stinger-cost-consent";
import { invokeSpecialistThroughRuntime } from "@/lib/specialists/runtime";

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

function publishStingerOperation(operation: StingerOperation): void {
  if (typeof window === "undefined" || typeof CustomEvent === "undefined") return;
  window.dispatchEvent(new CustomEvent<StingerOperation>(STINGER_OPERATION_EVENT, { detail: operation }));
}

async function invokeCommandCenter<T>(body: Record<string, unknown>): Promise<T> {
  let requestBody = body;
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
    const responseFailure = getCommandCenterFailure(data);
    if (responseFailure) throw new Error(redactSensitiveValues(responseFailure));
    operation = transitionStingerOperation(operation, "validating", new Date().toISOString());
    publishStingerOperation(operation);
    operation = transitionStingerOperation(operation, "completed", new Date().toISOString());
    publishStingerOperation(operation);
    return data as T;
  } catch (error) {
    const safeMessage = error instanceof Error ? redactSensitiveValues(error.message).slice(0, 500) : "Falha desconhecida na operação.";
    if (!["completed", "failed", "cancelled"].includes(operation.stage)) {
      operation = transitionStingerOperation(operation, "failed", new Date().toISOString(), safeMessage);
      publishStingerOperation(operation);
    }
    throw error;
  }
}

export type GitHubRepository = { name:string; fullName:string; private:boolean; description:string; defaultBranch:string; updatedAt:string; url:string };
export type GitHubFile = { path:string; sha:string; type:string };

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
export async function readGitHubFile(project:string,path:string,branch?:string): Promise<{path:string;content:string;truncated:boolean;sha:string}> {
  return invokeCommandCenter({action:"github-file",project,path,...(branch ? {branch} : {})});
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
  summary:string;limitations:string[];appSpec:string;screenCount:number;
}> {
  return invokeCommandCenter({action:"ks-c-generate-spec",appName,request});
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
