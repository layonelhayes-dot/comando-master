import { describe, expect, it } from "vitest";
import { authorizeRepositoryWrite, compareRepositoryFiles, createCommitPlan, planBranchCreation, validateGitRefName, validateRepositoryPath, validateRepositorySnapshot } from "../lib/specialists/ks-f";

describe("KS-F", () => {
  it("validates refs and prevents path traversal and Git metadata access", () => {
    expect(validateGitRefName("feature/database-layer")).toBe(true);
    expect(validateGitRefName("../main")).toBe(false);
    expect(validateGitRefName("feature/branch.lock")).toBe(false);
    expect(validateGitRefName("feature/name with space")).toBe(false);
    expect(validateGitRefName("feature/@")).toBe(true);
    expect(validateRepositoryPath("src/index.ts")).toBe(true);
    expect(validateRepositoryPath("../../secrets.env")).toBe(false);
    expect(validateRepositoryPath("/etc/passwd")).toBe(false);
    expect(validateRepositoryPath(".git/config")).toBe(false);
    expect(validateRepositoryPath("src/../secrets.env")).toBe(false);
    expect(validateRepositoryPath("src/file:name")).toBe(false);
  });
  it("validates repository snapshots and creates bounded commit plans", () => {
    expect(validateRepositorySnapshot({ name: "ksi-core", defaultBranch: "main", visibility: "private", files: [{ path: "README.md", content: "hello" }] }).valid).toBe(true);
    expect(validateRepositorySnapshot(null as never).valid).toBe(false);
    const plan = createCommitPlan({ message: "Add module", branch: "feature/ks-f", files: [{ path: "src/index.ts", content: "export {};" }] });
    expect(plan.requiresOwnerApproval).toBe(true);
    expect(plan.totalBytes).toBeGreaterThan(0);
    expect(() => createCommitPlan({ message: "Bad", branch: "main", files: [{ path: "../escape", content: "x" }] })).toThrow();
    expect(() => createCommitPlan({ message: "Bad", branch: "main", files: [{ path: "README.md", content: { data: "x" } as never }] })).toThrow();
    expect(() => createCommitPlan({ message: "Bad", branch: "main", maxFiles: 999999, files: [{ path: "README.md", content: "x" }] })).toThrow();
  });
  it("compares repository snapshots", () => {
    const result = compareRepositoryFiles([{ path: "a.txt", content: "old" }, { path: "gone.txt", content: "x" }], [{ path: "a.txt", content: "new" }, { path: "new.txt", content: "y" }]);
    expect(result.modified).toEqual(["a.txt"]);
    expect(result.added).toEqual(["new.txt"]);
    expect(result.removed).toEqual(["gone.txt"]);
    expect(() => compareRepositoryFiles([{ path: ".git/config", content: "x" }], [])).toThrow();
  });
  it("requires explicit approval for repository writes and full immutable SHA", () => {
    const plan = createCommitPlan({ message: "Commit", branch: "main", files: [{ path: "README.md", content: "updated" }] });
    expect(authorizeRepositoryWrite(plan, { repository: "ksi-core", permissions: ["repository:write"], ownerApproved: false })).toBe(false);
    expect(authorizeRepositoryWrite(plan, { repository: "ksi-core", permissions: ["repository:write"], ownerApproved: true })).toBe(true);
    expect(planBranchCreation({ name: "feature/new", baseCommit: "a".repeat(40) }).execution).toBe("adapter-required");
    expect(() => planBranchCreation({ name: "feature/new", baseCommit: "abcdef0123456789" })).toThrow(/40-character/i);
  });
});
