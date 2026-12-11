import { describe, expect, it } from "vitest";
import { createIsolatedRunnerPlan, validateIsolatedRunnerResult } from "../lib/specialists/ks-bt-runner";

describe("KS-BT isolated runner planning", () => {
  const sha = "a".repeat(40);

  it("creates a disposable, credential-free Node runner plan pinned to an exact commit", () => {
    const result = createIsolatedRunnerPlan({
      repository: "owner/project",
      headSha: sha,
      paths: ["package.json", "package-lock.json", "src/index.ts"],
    });
    expect(result.errors).toEqual([]);
    expect(result.plan).toMatchObject({
      repository: "owner/project",
      headSha: sha,
      platform: "node",
      sandbox: { required: true, checkout: "disposable", credentials: "none", network: "restricted" },
      commands: [
        { phase: "install", executable: "npm", args: ["ci", "--ignore-scripts", "--no-audit", "--no-fund"] },
        { phase: "test", executable: "npm", args: ["test"] },
        { phase: "build", executable: "npm", args: ["run", "build", "--if-present"] },
      ],
    });
  });

  it("requires lockfiles and rejects unsafe repository paths", () => {
    expect(createIsolatedRunnerPlan({
      repository: "owner/project", headSha: sha, paths: ["package.json"],
    }).errors.join(" ")).toContain("lockfile");
    expect(createIsolatedRunnerPlan({
      repository: "owner/project", headSha: sha, paths: ["../package.json"],
    }).errors.join(" ")).toContain("unsafe path");
    expect(createIsolatedRunnerPlan({
      repository: "owner/project", headSha: "main", paths: ["go.mod"],
    }).errors.join(" ")).toContain("40-character");
  });

  it("supports Android, Go, Rust and Python allowlisted command profiles", () => {
    expect(createIsolatedRunnerPlan({ repository: "owner/android", headSha: sha, paths: ["gradlew"] }).plan?.platform).toBe("android-gradle");
    expect(createIsolatedRunnerPlan({ repository: "owner/go", headSha: sha, paths: ["go.mod"] }).plan?.commands[0]?.args).toEqual(["test", "./..."]);
    expect(createIsolatedRunnerPlan({ repository: "owner/rust", headSha: sha, paths: ["Cargo.toml", "Cargo.lock"] }).plan?.platform).toBe("rust");
    expect(createIsolatedRunnerPlan({ repository: "owner/python", headSha: sha, paths: ["pyproject.toml"] }).plan?.platform).toBe("python");
    expect(createIsolatedRunnerPlan({ repository: "owner/rust", headSha: sha, paths: ["Cargo.toml"] }).errors.join(" ")).toContain("Cargo.lock");
  });

  it("rejects results that do not match the immutable project revision", () => {
    const result = {
      repository: "owner/project",
      headSha: sha,
      platform: "node",
      status: "passed",
      testCount: 5,
      passed: 4,
      failed: 0,
      skipped: 1,
      durationMs: 1000,
      evidenceRefs: ["artifact://runner/123"],
    };
    expect(validateIsolatedRunnerResult(result, { repository: "owner/project", headSha: sha })).toEqual([]);
    expect(validateIsolatedRunnerResult({ ...result, headSha: "b".repeat(40) }, { repository: "owner/project", headSha: sha }))
      .toContain("Runner result commit SHA does not match the requested immutable revision.");
    expect(validateIsolatedRunnerResult({ ...result, status: "passed", failed: 1 }, { repository: "owner/project", headSha: sha }))
      .toContain("A passed runner result must account for every test and contain no failures.");
    expect(validateIsolatedRunnerResult({
      ...result, testCount: 0, passed: 0, skipped: 0, evidenceRefs: [],
    }, { repository: "owner/project", headSha: sha }))
      .toContain("A passed runner result must include executed tests and at least one evidence reference.");
    expect(validateIsolatedRunnerResult({
      ...result, evidenceRefs: [],
    }, { repository: "owner/project", headSha: sha }))
      .toContain("A passed runner result must include executed tests and at least one evidence reference.");
  });
});
