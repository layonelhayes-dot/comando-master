import { describe, expect, it } from "vitest";
import { githubBranchRefPath } from "../../supabase/functions/command-center/github-ref";

describe("STINGER GitHub branch ref paths", () => {
  it("preserves nested branch separators for GitHub API routes", () => {
    expect(githubBranchRefPath("android/local-native-app")).toBe("android/local-native-app");
    expect(githubBranchRefPath("ksi/agent-123")).toBe("ksi/agent-123");
  });

  it("rejects empty, traversal, ambiguous, and malformed branch names", () => {
    for (const branch of [
      "",
      " ",
      "/feature",
      "feature/",
      "feature//nested",
      "feature/../main",
      "feature/./main",
      "feature name",
      "feature?ref=main",
      "x".repeat(201),
    ]) {
      expect(() => githubBranchRefPath(branch), branch).toThrow("Nome de branch inválido.");
    }
  });
});
