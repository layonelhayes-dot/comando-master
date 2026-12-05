import { describe, expect, it } from "vitest";
import { normalizePullRequestChecks } from "../../supabase/functions/command-center/pr-checks";

const check = (status = "completed", conclusion: string | null = "success") => ({
  id: 1, name: "unit tests", status, conclusion, html_url: "https://github.com/example/check",
});
const workflow = (status = "completed", conclusion: string | null = "success") => ({
  id: 2, name: "CI", display_title: "Validate", status, conclusion,
  html_url: "https://github.com/example/actions", head_branch: "feature/test",
});

describe("STINGER pull request check aggregation", () => {
  it("reports a failed workflow even when another check run succeeded", () => {
    const result = normalizePullRequestChecks({
      checks: [check()],
      workflows: [workflow("completed", "failure")],
      commitState: "success",
      statuses: [],
    });
    expect(result.status).toBe("failure");
  });

  it("does not report success when the latest workflow attempt was cancelled", () => {
    const result = normalizePullRequestChecks({
      checks: [check()],
      workflows: [workflow("completed", "cancelled")],
      commitState: "success",
      statuses: [],
    });
    expect(result.status).toBe("failure");
  });

  it("lets the latest successful rerun clear an older failure", () => {
    const result = normalizePullRequestChecks({
      checks: [check()],
      workflows: [workflow("completed", "success"), workflow("completed", "failure")],
      commitState: "success",
      statuses: [],
    });
    expect(result.status).toBe("success");
  });

  it("keeps the aggregate pending while a workflow is still running", () => {
    const result = normalizePullRequestChecks({
      checks: [check()],
      workflows: [workflow("in_progress", null)],
      commitState: "success",
      statuses: [],
    });
    expect(result.status).toBe("pending");
  });

  it("reports success only when checks and workflows have completed successfully", () => {
    const result = normalizePullRequestChecks({
      checks: [check()],
      workflows: [workflow()],
      commitState: "success",
      statuses: [],
    });
    expect(result.status).toBe("success");
  });

  it("uses workflow results when GitHub exposes no check runs", () => {
    const result = normalizePullRequestChecks({
      checks: [],
      workflows: [workflow("completed", "failure")],
      commitState: null,
      statuses: [],
    });
    expect(result.status).toBe("failure");
    expect(result.source).toBe("actions");
  });
});
