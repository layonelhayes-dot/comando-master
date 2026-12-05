/** Only source, test and KS-C files may be selected for evidence-based PR repair. */
export function isStingerRepairCandidatePath(path: string): boolean {
  if (typeof path !== "string" || !path || path.length > 500 || path.startsWith("/") ||
      path.includes("\\") || path.includes("//") || path.split("/").some(part => !part || part === "." || part === "..")) return false;
  const allowedRoot = path.startsWith("src/") || path.startsWith("supabase/functions/") || path.startsWith("ks-c/");
  const allowedExtension = /\.(tsx?|jsx?|mjs|cjs|json|css|scss|html|sql|md|ya?ml|toml|java|kt|py|go|rs|sh)$/i.test(path);
  const forbiddenPath = /(^|\/)(node_modules|dist|build|coverage|\.git|vendor|target|\.env(?:\.[^/]*)?)(\/|$)|(^|\/)([^/]*\.lock|[^/]*\.min\.[^/]+)$/i.test(path);
  const forbiddenName = /(^|\/)(package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lock)$/i.test(path);
  return allowedRoot && allowedExtension && !forbiddenPath && !forbiddenName;
}

export type PullRequestCheck = { id:number; name:string; status:string; conclusion:string|null; html_url:string };
export type PullRequestWorkflowRun = { id:number; name:string; display_title:string; status:string; conclusion:string|null; html_url:string; head_branch:string };
export type PullRequestCommitStatus = { context:string; state:string; target_url:string|null; description:string|null };

export function normalizePullRequestChecks(input: {
  checks: PullRequestCheck[];
  workflows: PullRequestWorkflowRun[];
  commitState: string | null;
  statuses: PullRequestCommitStatus[];
}) {
  const { checks, workflows, commitState, statuses } = input;
  const useActionsFallback = checks.length === 0 && workflows.length > 0;
  // GitHub returns workflow attempts newest-first. Keep only the latest attempt
  // per workflow so a successful rerun clears an older failure.
  const latestWorkflows = workflows.filter((item, index) =>
    workflows.findIndex(candidate => candidate.name === item.name) === index);
  const checkRuns = checks.length > 0
    ? checks.map(item => ({ name:item.name,status:item.status,conclusion:item.conclusion,url:item.html_url }))
    : latestWorkflows.length > 0
      ? latestWorkflows.map(item => ({ name:item.name + " — " + item.display_title,status:item.status,conclusion:item.conclusion,url:item.html_url }))
      : statuses.map(item => ({
          name:item.context,
          status:item.state === "pending" ? "in_progress" : "completed",
          conclusion:item.state === "success" ? "success" : item.state === "failure" || item.state === "error" ? "failure" : null,
          url:item.target_url ?? "",
        }));
  if (!checkRuns.length && (commitState === "failure" || commitState === "error")) {
    checkRuns.push({ name:"Commit status",status:"completed",conclusion:"failure",url:"" });
  }
  const hasFailedCheck = checkRuns.some(item =>
    item.status === "completed" && ["failure","timed_out","action_required","cancelled","startup_failure","stale"].includes(item.conclusion ?? ""));
  // Check Runs are GitHub's canonical aggregate when present. Workflow runs
  // are a fallback only; mixing both can let an unrelated run override the
  // authoritative check-run result.
  const hasFailedWorkflow = checks.length === 0 && latestWorkflows.some(item =>
    item.status === "completed" && ["failure","timed_out","action_required","cancelled","startup_failure","stale"].includes(item.conclusion ?? ""));
  const hasPendingWorkflow = checks.length === 0 && latestWorkflows.some(item => item.status !== "completed");
  const hasPendingCheck = checkRuns.some(item => item.status !== "completed");
  const aggregateStatus = hasFailedCheck || hasFailedWorkflow || commitState === "failure" || commitState === "error" ? "failure" :
    hasPendingCheck || hasPendingWorkflow || !checkRuns.length ? "pending" :
    commitState === "success" || checkRuns.every(item => item.status === "completed" && item.conclusion === "success") ? "success" : "pending";
  return {
    checkRuns,
    status:aggregateStatus,
    source:checks.length > 0 ? "checks" as const : useActionsFallback ? "actions" as const : "statuses" as const,
  };
}
/** Identify test files separately so automatic repairs require direct CI evidence for them. */
export function isStingerTestPath(path: string): boolean {
  return /(^|\\/)(?:__tests__|test|tests)(\\/|$)|\\.(?:test|spec)\\.[^.]+$/i.test(path);
}

/** A test file is repairable only when an annotation or job log names that exact path. */
export function hasDirectStingerTestEvidence(path: string, evidence: readonly string[]): boolean {
  return isStingerTestPath(path) && evidence.some(item => item.includes(path));
}
