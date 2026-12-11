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

  it("requires owner confirmation before revoking stored credentials", () => {
    expect(requiresCriticalConfirmation("credential-revoke")).toBe(true);
    expect(hasCriticalConfirmation("credential-revoke", false)).toBe(false);
    expect(hasCriticalConfirmation("credential-revoke", true)).toBe(true);
  });

  it("requires owner confirmation before storing integration credentials", () => {
    expect(requiresCriticalConfirmation("integration-save")).toBe(true);
    expect(hasCriticalConfirmation("integration-save", false)).toBe(false);
    expect(hasCriticalConfirmation("integration-save", true)).toBe(true);
  });

  it("binds an approval digest to the exact project, branch, request, context and commit SHA", async () => {
    const headSha = "a".repeat(40);
    const digest = await createOperationRequestDigest("owner/repo", "feature/work", "add a settings page", "selected source files", headSha);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    await expect(createOperationRequestDigest("owner/repo", "main", "add a settings page", "selected source files", headSha)).resolves.not.toBe(digest);
    await expect(createOperationRequestDigest("owner/repo", "feature/work", "delete settings", "selected source files", headSha)).resolves.not.toBe(digest);
    await expect(createOperationRequestDigest("owner/repo", "feature/work", "add a settings page", "different source files", headSha)).resolves.not.toBe(digest);
    await expect(createOperationRequestDigest("owner/repo", "feature/work", "add a settings page", "selected source files", "b".repeat(40))).resolves.not.toBe(digest);
    await expect(createOperationRequestDigest("owner/repo", "feature/work", "add a settings page", "selected source files")).rejects.toThrow("SHA completo");
    await expect(createOperationRequestDigest("owner/repo", "feature/work", "add a settings page", "selected source files", "short")).rejects.toThrow("SHA completo");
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

  it("requires owner confirmation before potentially billable provider-backed requests", () => {
    const costSensitiveActions = [
      "analyze", "analyze-image", "browser-plan", "chat", "chat-openai",
      "edit-image", "generate-image", "integration-test-provider", "web-search",
    ];
    for (const action of costSensitiveActions) {
      expect(requiresCriticalConfirmation(action), action).toBe(true);
      expect(hasCriticalConfirmation(action, false), action).toBe(false);
      expect(hasCriticalConfirmation(action, true), action).toBe(true);
    }
  });

  it("keeps registered local or read-only operations available without critical confirmation", () => {
    const readOnlyActions = [
      "alerts", "file-process", "github-file", "github-pr-checks",
      "github-repositories", "github-runs", "github-tree", "github-workflows",
      "integration-list", "integration-test", "intelligence-events",
      "ks-c-generate-spec", "render-services", "task-history", "vercel-projects",
    ];
    for (const action of readOnlyActions) {
      expect(requiresCriticalConfirmation(action), action).toBe(false);
      expect(hasCriticalConfirmation(action, false), action).toBe(true);
    }
  });

  it("fails closed for unclassified or newly added actions", () => {
    for (const action of ["future-write-operation", "unknown-action", "integration-rotate-secret"]) {
      expect(requiresCriticalConfirmation(action), action).toBe(true);
      expect(hasCriticalConfirmation(action, false), action).toBe(false);
      expect(hasCriticalConfirmation(action, true), action).toBe(true);
    }
  });
});
