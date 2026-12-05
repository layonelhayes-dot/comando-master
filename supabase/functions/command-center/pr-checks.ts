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
  const checkRuns = checks.length > 0
    ? checks.map(item => ({ name:item.name,status:item.status,conclusion:item.conclusion,url:item.html_url }))
    : workflows.length > 0
      ? workflows.map(item => ({ name:item.name + " — " + item.display_title,status:item.status,conclusion:item.conclusion,url:item.html_url }))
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
  // Check Runs and Actions runs are separate GitHub views. A successful subset
  // of check runs must not hide a failed or still-running workflow.
  // GitHub can return multiple attempts for the same workflow on one SHA.
  // Its runs endpoint is newest-first, so only the latest run per workflow
  // should determine the aggregate (a successful rerun clears an old failure).
  const latestWorkflows = workflows.filter((item, index) =>
    workflows.findIndex(candidate => candidate.name === item.name) === index);
  // Check Runs are GitHub's canonical aggregate when present. Workflow runs
  // are a fallback only; mixing both can let an unrelated/older run override
  // the authoritative check-run result.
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
