import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  parseTestEngineerPlan,
  validateTestExecutionResult,
  type TestExecutionResult,
} from "./test-engineer-tools.ts";

const plan = {
  summary: "Validar autenticação e tratamento de erros.",
  testCases: [
    { id: "AUTH-001", category: "positive", target: "login válido", expected: "A sessão é criada." },
    { id: "AUTH-002", category: "negative", target: "senha inválida", expected: "Acesso recusado sem revelar detalhes." },
    { id: "AUTH-003", category: "regression", target: "sessão expirada", expected: "A sessão é invalidada." },
  ],
};

const expected = { repository: "owner/repo", headSha: "a".repeat(40) };
const attestedResult: TestExecutionResult = {
  repository: expected.repository,
  headSha: expected.headSha,
  platform: "node",
  status: "passed",
  testCount: 3,
  passed: 3,
  failed: 0,
  skipped: 0,
  durationMs: 1200,
  evidenceRefs: ["artifact://ksbt/job-1/junit.xml"],
  attestation: {
    keyId: "ksbt-runner-test-key",
    manifestSha256: "b".repeat(64),
    signature: "dGVzdC1zaWduYXR1cmU=",
  },
};

Deno.test("Test Engineer accepts a bounded structured test plan", () => {
  const parsed = parseTestEngineerPlan(JSON.stringify(plan));
  assertEquals(parsed.testCases.length, 3);
  assertEquals(parsed.testCases[1].category, "negative");
});

Deno.test("Test Engineer rejects malformed, oversized and unsafe plans", () => {
  for (const value of [
    "not-json",
    JSON.stringify({ ...plan, testCases: [] }),
    JSON.stringify({ ...plan, testCases: Array.from({ length: 21 }, (_, i) => ({ id: "T-" + i, category: "positive", target: "x", expected: "y" })) }),
    JSON.stringify({ ...plan, testCases: [{ id: "T-1", category: "shell", target: "npm test", expected: "run", command: "sh -c id" }] }),
    JSON.stringify({ ...plan, summary: "api_key=secret-value" }),
  ]) {
    try {
      parseTestEngineerPlan(value);
      throw new Error("Expected unsafe test plan to be rejected.");
    } catch (error) {
      if (error instanceof Error && error.message === "Expected unsafe test plan to be rejected.") throw error;
    }
  }
});

Deno.test("Test Engineer rejects expanded provider and cloud credential patterns", () => {
  const fineGrainedGithubToken = String.fromCharCode(103, 105, 116, 104, 117, 98, 95, 112, 97, 116, 95) + "123456789012345678901234567890";
  const cloudAccessId = String.fromCharCode(65, 75, 73, 65) + "1234567890ABCDEF";
  const nvidiaToken = String.fromCharCode(110, 118, 97, 112, 105, 45) + "123456789012345678901234567890";
  const unsafePlans = [
    { ...plan, summary: fineGrainedGithubToken },
    { ...plan, testCases: [{ ...plan.testCases[0], expected: cloudAccessId }] },
    { ...plan, testCases: [{ ...plan.testCases[0], target: nvidiaToken }] },
  ];
  for (const unsafePlan of unsafePlans) {
    let rejected = false;
    try {
      parseTestEngineerPlan(JSON.stringify(unsafePlan));
    } catch {
      rejected = true;
    }
    assertEquals(rejected, true);
  }
});

Deno.test("Test Engineer rejects untrusted or mismatched execution evidence", async () => {
  const verifier = async () => true;
  const unsigned = { ...attestedResult, attestation: undefined };
  const wrongSha = { ...attestedResult, headSha: "c".repeat(40) };
  const inconsistent = { ...attestedResult, testCount: 4 };
  const noEvidence = { ...attestedResult, evidenceRefs: [] };
  const unsafeEvidence = { ...attestedResult, evidenceRefs: ["https://user:password@example.com/report.xml"] };
  const noSignature = { ...attestedResult, attestation: { ...attestedResult.attestation, signature: "" } };
  for (const value of [unsigned, wrongSha, inconsistent, noEvidence, unsafeEvidence, noSignature]) {
    await assertRejects(() => validateTestExecutionResult(value, expected, verifier));
  }
});

Deno.test("Test Engineer requires a trusted attestation verifier and exact repository revision", async () => {
  await assertRejects(() => validateTestExecutionResult(attestedResult, expected));
  const result = await validateTestExecutionResult(attestedResult, expected, async () => true);
  assertEquals(result.trust, "attested");
  assertEquals(result.status, "passed");
});

Deno.test("Test Engineer never upgrades a runner result when attestation verification fails", async () => {
  await assertRejects(() => validateTestExecutionResult(attestedResult, expected, async () => false));
});

Deno.test("Test Engineer does not accept zero-test success", async () => {
  await assertRejects(() => validateTestExecutionResult({
    ...attestedResult, testCount: 0, passed: 0, evidenceRefs: ["artifact://empty"],
  }, expected, async () => true));
});

Deno.test("Test Engineer rejects a nominal pass when every test was skipped", async () => {
  await assertRejects(() => validateTestExecutionResult({
    ...attestedResult,
    testCount: 2,
    passed: 0,
    failed: 0,
    skipped: 2,
  }, expected, async () => true));
});

Deno.test("Test Engineer rejects duplicate case identifiers and unsafe repository scope", async () => {
  const duplicate = {
    summary: "Plano duplicado.",
    testCases: [
      { id: "DUP-1", category: "positive", target: "primeiro", expected: "ok" },
      { id: "DUP-1", category: "negative", target: "segundo", expected: "erro" },
    ],
  };
  try {
    parseTestEngineerPlan(JSON.stringify(duplicate));
    throw new Error("Expected duplicate case identifiers to be rejected.");
  } catch (error) {
    if (error instanceof Error && error.message === "Expected duplicate case identifiers to be rejected.") throw error;
  }
  await assertRejects(() => validateTestExecutionResult(
    attestedResult,
    { repository: "owner/..", headSha: expected.headSha },
    async () => true,
  ));
});
