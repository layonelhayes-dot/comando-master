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
      sandbox: { required: true, checkout: "disposable", credentials: "none", network: "none" },
      commands: [
        { phase: "install", executable: "npm", args: ["ci", "--offline", "--ignore-scripts", "--no-audit", "--no-fund"] },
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
    expect(createIsolatedRunnerPlan({ repository: "owner/go", headSha: sha, paths: ["go.mod"] }).plan?.commands[0]?.args).toEqual(["test", "-mod=readonly", "./..."]);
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


describe("KS-BT delivery gate", () => {
  const sha = "c".repeat(40);
  const validInput = () => ({
    repository: "owner/project",
    headSha: sha,
    build: { repository: "owner/project", headSha: sha, status: "passed", artifactRefs: ["artifact://build/1"] },
    tests: {
      repository: "owner/project", headSha: sha, platform: "node", status: "passed",
      testCount: 8, passed: 8, failed: 0, skipped: 0, durationMs: 1200,
      evidenceRefs: ["artifact://tests/1"],
    },
    security: {
      repository: "owner/project", headSha: sha, status: "passed",
      criticalFindings: 0, highFindings: 0, evidenceRefs: ["artifact://security/1"],
    },
  });

  it("permits release review only when build, tests and security evidence match the same SHA", async () => {
    const { evaluateDeliveryGate } = await import("../lib/specialists/ks-bt-runner");
    expect(evaluateDeliveryGate(validInput())).toMatchObject({
      status: "ready", repository: "owner/project", headSha: sha, reasons: [],
      evidenceRefs: ["artifact://build/1", "artifact://tests/1", "artifact://security/1"],
    });
  });

  it("blocks mismatched revisions, failed builds and unresolved high or critical findings", async () => {
    const { evaluateDeliveryGate } = await import("../lib/specialists/ks-bt-runner");
    const input = validInput();
    input.build.headSha = "d".repeat(40);
    input.security.highFindings = 1;
    input.tests.status = "failed";
    const result = evaluateDeliveryGate(input);
    expect(result.status).toBe("blocked");
    expect(result.reasons.some(reason => reason.includes("Build evidence commit SHA"))).toBe(true);
    expect(result.reasons).toContain("KS-BT test execution did not pass.");
    expect(result.reasons).toContain("Security evidence contains unresolved high findings.");
  });

  it("blocks incomplete evidence and malformed inputs without throwing", async () => {
    const { evaluateDeliveryGate } = await import("../lib/specialists/ks-bt-runner");
    expect(evaluateDeliveryGate(null).status).toBe("blocked");
    const input = validInput();
    input.build.artifactRefs = [];
    input.security.criticalFindings = -1;
    expect(evaluateDeliveryGate(input).status).toBe("blocked");
  });

  it("redacts secret-shaped values from returned delivery evidence references", async () => {
    const { evaluateDeliveryGate } = await import("../lib/specialists/ks-bt-runner");
    const input = validInput();
    input.build.artifactRefs = ["artifact://build/1?token=private-value"];
    const result = evaluateDeliveryGate(input);
    expect(result.status).toBe("ready");
    expect(JSON.stringify(result.evidenceRefs)).not.toContain("private-value");
    expect(JSON.stringify(result.evidenceRefs)).toContain("[REDACTED]");
  });

});
