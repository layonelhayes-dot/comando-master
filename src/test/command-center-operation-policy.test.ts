import { describe, expect, it } from "vitest";
import { createOperationRequestDigest, hasCriticalConfirmation, requiresCriticalConfirmation } from "../../supabase/functions/command-center/operation-policy";

describe("STINGER critical operation policy", () => {
  it("requires explicit confirmation before creating a GitHub repository", () => {
    expect(requiresCriticalConfirmation("github-create-repository")).toBe(true);
    expect(hasCriticalConfirmation("github-create-repository", false)).toBe(false);
    expect(hasCriticalConfirmation("github-create-repository", true)).toBe(true);
  });

  it("requires confirmation for repository code execution", () => {
    expect(requiresCriticalConfirmation("execute")).toBe(true);
    expect(hasCriticalConfirmation("execute", false)).toBe(false);
    expect(hasCriticalConfirmation("execute", true)).toBe(true);
  });

  it("requires explicit confirmation before issuing an execution approval", () => {
    expect(requiresCriticalConfirmation("operation-approval-issue")).toBe(true);
    expect(hasCriticalConfirmation("operation-approval-issue", false)).toBe(false);
    expect(hasCriticalConfirmation("operation-approval-issue", true)).toBe(true);
  });

  it("requires owner confirmation before a STINGER repair mutates a PR branch", () => {
    expect(requiresCriticalConfirmation("repair-pr")).toBe(true);
    expect(hasCriticalConfirmation("repair-pr", false)).toBe(false);
    expect(hasCriticalConfirmation("repair-pr", true)).toBe(true);
  });

  it("requires owner confirmation before storing integration credentials", () => {
    expect(requiresCriticalConfirmation("integration-save")).toBe(true);
    expect(hasCriticalConfirmation("integration-save", false)).toBe(false);
    expect(hasCriticalConfirmation("integration-save", true)).toBe(true);
  });

  it("binds an approval digest to the exact project, branch, request and execution context", async () => {
    const digest = await createOperationRequestDigest("owner/repo", "feature/work", "add a settings page", "selected source files");
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    await expect(createOperationRequestDigest("owner/repo", "main", "add a settings page", "selected source files")).resolves.not.toBe(digest);
    await expect(createOperationRequestDigest("owner/repo", "feature/work", "delete settings", "selected source files")).resolves.not.toBe(digest);
    await expect(createOperationRequestDigest("owner/repo", "feature/work", "add a settings page", "different source files")).resolves.not.toBe(digest);
  });

  it("requires confirmation for every currently registered mutating integration and deployment action", () => {
    const criticalActions = [
      "browser-automate",
      "github-dispatch",
      "github-create-repository",
      "vercel-deploy",
      "vercel-domain-change",
      "render-deploy",
      "render-delete",
      "supabase-delete",
      "supabase-permission-change",
      "credential-revoke",
      "integration-configure",
      "integration-configure-platform",
    ];
    for (const action of criticalActions) {
      expect(requiresCriticalConfirmation(action), action).toBe(true);
      expect(hasCriticalConfirmation(action, false), action).toBe(false);
      expect(hasCriticalConfirmation(action, true), action).toBe(true);
    }
  });

  it("keeps read-only repository discovery available without critical confirmation", () => {
    expect(requiresCriticalConfirmation("github-repositories")).toBe(false);
    expect(hasCriticalConfirmation("github-repositories", false)).toBe(true);
  });
});
