import { describe, expect, it } from "vitest";
import { hasDirectStingerTestEvidence, isStingerRepairCandidatePath, isStingerTestPath, normalizePullRequestChecks } from "../../supabase/functions/command-center/pr-checks";

const check = (status = "completed", conclusion: string | null = "success") => ({
  id: 1, name: "unit tests", status, conclusion, html_url: "https://github.com/example/check",
});
const workflow = (status = "completed", conclusion: string | null = "success") => ({
  id: 2, name: "CI", display_title: "Validate", status, conclusion,
  html_url: "https://github.com/example/actions", head_branch: "feature/test",
});

describe("STINGER repair candidate selection", () => {
  it("includes test files so CI failures in tests can be repaired", () => {
    expect(isStingerRepairCandidatePath("src/test/command-center-pr-checks.test.ts")).toBe(true);
    expect(isStingerRepairCandidatePath("ks-c/tests/test_validate_app_spec.py")).toBe(true);
  });

  it("requires direct CI evidence before selecting a test file for repair", () => {
    const path = "src/test/command-center-pr-checks.test.ts";
    expect(isStingerTestPath(path)).toBe(true);
    expect(hasDirectStingerTestEvidence(path, ["LOG: FAIL " + path + " > assertion"])).toBe(true);
    expect(hasDirectStingerTestEvidence(path, ["LOG: another test failed"])).toBe(false);
    expect(isStingerTestPath("src/lib/command-center.ts")).toBe(false);
  });

  it("includes implementation files and excludes secrets, dependencies and generated output", () => {
    expect(isStingerRepairCandidatePath("supabase/functions/command-center/index.ts")).toBe(true);
    expect(isStingerRepairCandidatePath("package-lock.json")).toBe(false);
    expect(isStingerRepairCandidatePath("src/.env.local")).toBe(false);
    expect(isStingerRepairCandidatePath("node_modules/example/index.ts")).toBe(false);
    expect(isStingerRepairCandidatePath("dist/bundle.ts")).toBe(false);
  });
});

describe("STINGER pull request check aggregation", () => {
  it("uses workflow failure when the Checks API has no results", () => {
    const result = normalizePullRequestChecks({
      checks: [],
      workflows: [workflow("completed", "failure")],
      commitState: null,
      statuses: [],
    });
    expect(result.status).toBe("failure");
  });

  it("does not report success when the latest workflow attempt was cancelled", () => {
    const result = normalizePullRequestChecks({
      checks: [],
      workflows: [workflow("completed", "cancelled")],
      commitState: null,
      statuses: [],
    });
    expect(result.status).toBe("failure");
  });

  it("lets the latest successful rerun clear an older failure", () => {
    const result = normalizePullRequestChecks({
      checks: [],
      workflows: [workflow("completed", "success"), workflow("completed", "failure")],
      commitState: null,
      statuses: [],
    });
    expect(result.status).toBe("success");
  });

  it("keeps the aggregate pending while a workflow is still running", () => {
    const result = normalizePullRequestChecks({
      checks: [],
      workflows: [workflow("in_progress", null)],
      commitState: null,
      statuses: [],
    });
    expect(result.status).toBe("pending");
  });

  it("reports success only when checks and workflows have completed successfully", () => {
    const result = normalizePullRequestChecks({
      checks: [],
      workflows: [workflow()],
      commitState: null,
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
