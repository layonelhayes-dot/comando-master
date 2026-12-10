import { describe, expect, it } from "vitest";
import { authorizeRepositoryWrite, compareRepositoryFiles, createCommitPlan, planBranchCreation, validateGitRefName, validateRepositoryPath, validateRepositorySnapshot } from "../lib/specialists/ks-f";

describe("KS-F", () => {
  it("validates refs and prevents path traversal", () => {
    expect(validateGitRefName("feature/database-layer")).toBe(true);
    expect(validateGitRefName("../main")).toBe(false);
    expect(validateGitRefName("feature/.lock/config")).toBe(false);
    expect(validateGitRefName("feature/file.lock/subdir")).toBe(false);
    expect(validateRepositoryPath("src/index.ts")).toBe(true);
    expect(validateRepositoryPath("../../secrets.env")).toBe(false);
    expect(validateRepositoryPath("/etc/passwd")).toBe(false);
  });
  it("validates repository snapshots and creates bounded commit plans", () => {
    expect(validateRepositorySnapshot({ name: "ksi-core", defaultBranch: "main", visibility: "private", files: [{ path: "README.md", content: "hello" }] }).valid).toBe(true);
    const plan = createCommitPlan({ message: "Add module", branch: "feature/ks-f", files: [{ path: "src/index.ts", content: "export {};" }] });
    expect(plan.requiresOwnerApproval).toBe(true);
    expect(plan.totalBytes).toBeGreaterThan(0);
    expect(() => createCommitPlan({ message: "Bad", branch: "main", files: [{ path: "../escape", content: "x" }] })).toThrow();
  });
  it("compares repository snapshots", () => {
    const result = compareRepositoryFiles([{ path: "a.txt", content: "old" }, { path: "gone.txt", content: "x" }], [{ path: "a.txt", content: "new" }, { path: "new.txt", content: "y" }]);
    expect(result.modified).toEqual(["a.txt"]);
    expect(result.added).toEqual(["new.txt"]);
    expect(result.removed).toEqual(["gone.txt"]);
  });
  it("requires explicit approval for repository writes", () => {
    const plan = createCommitPlan({ message: "Commit", branch: "main", files: [{ path: "README.md", content: "updated" }] });
    expect(authorizeRepositoryWrite(plan, { repository: "ksi-core", permissions: ["repository:write"], ownerApproved: false })).toBe(false);
    expect(authorizeRepositoryWrite(plan, { repository: "ksi-core", permissions: ["repository:write"], ownerApproved: true })).toBe(true);
    expect(planBranchCreation({ name: "feature/new", baseCommit: "abcdef0123456789" }).execution).toBe("adapter-required");
  });
  it("rejects control characters, Git metadata paths and case or Unicode path collisions", () => {
    expect(validateRepositoryPath("src/.git/config")).toBe(false);
    expect(validateRepositoryPath("src/unsafe\\nfile.ts")).toBe(false);
    expect(validateRepositoryPath("src\\\\secret.ts")).toBe(false);
    expect(validateRepositorySnapshot({
      name: "ksi-core", defaultBranch: "main", visibility: "private",
      files: [{ path: "src/A.ts", content: "a" }, { path: "src/a.ts", content: "b" }],
    }).valid).toBe(false);
    expect(validateRepositorySnapshot({
      name: "ksi-core", defaultBranch: "main", visibility: "private",
      files: [{ path: "src/caf\u00e9.ts", content: "a" }, { path: "src/cafe\u0301.ts", content: "b" }],
    }).valid).toBe(false);
    expect(validateRepositorySnapshot(null as never).valid).toBe(false);
  });

  it("bounds commit plans and rejects malformed file content", () => {
    expect(() => createCommitPlan({ message: "x", branch: "main", files: [{ path: "a.ts", content: { code: true } as never }] })).toThrow(/invalid path or content/i);
    expect(() => createCommitPlan({ message: "x", branch: "main", files: [{ path: "a.ts", content: "x" }], maxFiles: 51 })).toThrow(/hard maximum/i);
    expect(() => createCommitPlan({ message: "x", branch: "main", files: [{ path: "a.ts", content: "x".repeat(1_000_001) }] })).toThrow(/1000000/);
    expect(() => createCommitPlan({ message: "x", branch: "main", files: [
      { path: "src/A.ts", content: "a" }, { path: "src/a.ts", content: "b" },
    ] })).toThrow(/duplicate/i);
  });

  it("rejects unsafe comparisons and tampered commit plans", () => {
    expect(() => compareRepositoryFiles(
      [{ path: "../escape", content: "x" }], [],
    )).toThrow(/invalid path/i);
    const plan = createCommitPlan({ message: "Commit", branch: "main", files: [{ path: "README.md", content: "updated" }] });
    expect(authorizeRepositoryWrite({ ...plan, totalBytes: plan.totalBytes + 1 } as never, {
      repository: "ksi-core", permissions: ["repository:write"], ownerApproved: true,
    })).toBe(false);
    expect(authorizeRepositoryWrite(plan, {
      repository: "ksi-core", permissions: ["repository:write"], ownerApproved: true,
    })).toBe(true);
  });

});
