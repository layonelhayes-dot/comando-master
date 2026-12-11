import { redactSecurityText } from "./ks-s";

export type TestCase = Readonly<{ id: string; title: string; kind: "unit" | "integration" | "e2e" | "regression"; required: boolean }>;
export type TestResult = Readonly<{
  testId: string; status: "passed" | "failed" | "skipped"; durationMs: number; recordedAt: string;
  failureKey?: string; command?: string; evidence?: readonly string[];
}>;

const MAX_PLAN_NAME = 160;
const MAX_CASES = 1_000;
const MAX_RESULTS = 5_000;
const MAX_ID = 128;
const MAX_TITLE = 500;
const MAX_FAILURE_KEY = 160;
const MAX_COMMAND_LENGTH = 1_000;
const MAX_EVIDENCE = 20;
const MAX_EVIDENCE_REF = 512;
const MAX_DURATION_MS = Number.MAX_SAFE_INTEGER;
const MAX_TIMESTAMP_LENGTH = 64;
const TEST_KINDS = new Set(["unit", "integration", "e2e", "regression"]);
const TEST_STATUSES = new Set(["passed", "failed", "skipped"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function normalizeTestCase(value: unknown): { item?: TestCase; errors: string[] } {
  const errors: string[] = [];
  if (!isRecord(value)) return { errors: ["Test case must be an object."] };
  const id = typeof value.id === "string" ? value.id.trim() : "";
  const title = typeof value.title === "string" ? value.title.trim() : "";
  if (!id || id.length > MAX_ID) errors.push("Test case id is required and must be at most 128 characters.");
  if (!title || title.length > MAX_TITLE) errors.push("Test case title is required and must be at most 500 characters.");
  if (typeof value.kind !== "string" || !TEST_KINDS.has(value.kind)) errors.push("Unsupported test kind.");
  if (typeof value.required !== "boolean") errors.push("Test case required flag must be boolean.");
  if (errors.length) return { errors };
  return { item: { id, title, kind: value.kind as TestCase["kind"], required: value.required as boolean }, errors };
}

export function validateTestCase(item: TestCase): string[] {
  return normalizeTestCase(item).errors;
}

export function createTestPlan(name: string, cases: readonly TestCase[]) {
  const errors: string[] = [];
  const normalizedName = typeof name === "string" ? name.trim() : "";
  if (!normalizedName || normalizedName.length > MAX_PLAN_NAME) {
    errors.push("Test plan name is required and must be at most 160 characters.");
  }
  if (!Array.isArray(cases)) {
    errors.push("Test cases must be an array.");
    return { name: normalizedName.slice(0, MAX_PLAN_NAME), cases: [] as TestCase[], errors };
  }
  if (cases.length > MAX_CASES) errors.push(`Test plan exceeds ${MAX_CASES} cases.`);
  const seen = new Set<string>();
  const normalized: TestCase[] = [];
  for (const raw of cases.slice(0, MAX_CASES)) {
    const result = normalizeTestCase(raw);
    errors.push(...result.errors);
    if (!result.item) continue;
    if (seen.has(result.item.id)) errors.push(`Duplicate test case id: ${result.item.id}`);
    else {
      seen.add(result.item.id);
      normalized.push(result.item);
    }
  }
  return { name: normalizedName.slice(0, MAX_PLAN_NAME), cases: normalized, errors };
}

type ValidTestResult = {
  testId: string; status: TestResult["status"]; durationMs: number; recordedAt: string;
  failureKey?: string; command?: string; evidence?: readonly string[];
};

function isValidTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || value.length > MAX_TIMESTAMP_LENGTH) return false;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
  const datePart = value.slice(0, 10);
  const date = new Date(datePart + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === datePart
    && Number.isFinite(Date.parse(value));
}

function averageDuration(items: readonly ValidTestResult[]): number {
  let average = 0;
  let count = 0;
  for (const item of items) {
    count += 1;
    average += (item.durationMs - average) / count;
  }
  return average;
}

function normalizeTestResult(value: unknown): { item?: ValidTestResult; errors: string[] } {
  const errors: string[] = [];
  if (!isRecord(value)) return { errors: ["Test result must be an object."] };
  const testId = typeof value.testId === "string" ? value.testId.trim() : "";
  if (!testId || testId.length > MAX_ID) errors.push("Test id is required and must be at most 128 characters.");
  if (typeof value.status !== "string" || !TEST_STATUSES.has(value.status)) errors.push("Test status is invalid.");
  if (typeof value.durationMs !== "number" || !Number.isFinite(value.durationMs) || value.durationMs < 0 || value.durationMs > MAX_DURATION_MS) {
    errors.push("Test duration must be a non-negative finite number.");
  }
  if (!isValidTimestamp(value.recordedAt)) {
    errors.push("Test timestamp is invalid.");
  }
  if (value.failureKey !== undefined && typeof value.failureKey !== "string") errors.push("Failure key must be text.");
  if (value.command !== undefined && (typeof value.command !== "string" || value.command.length > MAX_COMMAND_LENGTH)) {
    errors.push("Test command must be text of at most 1000 characters.");
  }
  if (value.evidence !== undefined && (!Array.isArray(value.evidence)
    || value.evidence.length > MAX_EVIDENCE
    || !value.evidence.every((entry) => typeof entry === "string" && entry.trim().length > 0 && entry.length <= MAX_EVIDENCE_REF))) {
    errors.push("Test evidence must contain at most 20 non-empty text references of at most 512 characters.");
  }
  if (errors.length) return { errors };
  return {
    item: {
      testId,
      status: value.status as TestResult["status"],
      durationMs: value.durationMs as number,
      recordedAt: value.recordedAt as string,
      ...(typeof value.failureKey === "string" && value.failureKey.trim()
        ? { failureKey: redactSecurityText(value.failureKey.trim()).slice(0, MAX_FAILURE_KEY) } : {}),
      ...(typeof value.command === "string" && value.command.trim()
        ? { command: redactSecurityText(value.command.trim()).slice(0, MAX_COMMAND_LENGTH) } : {}),
      ...(Array.isArray(value.evidence) && value.evidence.length
        ? { evidence: value.evidence.map((entry) => redactSecurityText((entry as string).trim()).slice(0, MAX_EVIDENCE_REF)) } : {}),
    },
    errors,
  };
}

function validResults(results: readonly TestResult[]) {
  const errors: string[] = [];
  if (!Array.isArray(results)) return { items: [] as ValidTestResult[], errors: ["Test results must be an array."] };
  if (results.length > MAX_RESULTS) errors.push(`Test result batch exceeds ${MAX_RESULTS} entries.`);
  const items: ValidTestResult[] = [];
  results.slice(0, MAX_RESULTS).forEach((raw, index) => {
    const normalized = normalizeTestResult(raw);
    for (const error of normalized.errors) errors.push(`Result ${index + 1}: ${error}`);
    if (normalized.item) items.push(normalized.item);
  });
  return { items, errors };
}

function deduplicateTestResults(items: readonly ValidTestResult[]) {
  const seen = new Set<string>();
  const unique: ValidTestResult[] = [];
  const errors: string[] = [];
  for (const item of items) {
    if (seen.has(item.testId)) {
      errors.push(`Duplicate test result identity: ${item.testId}`);
      continue;
    }
    seen.add(item.testId);
    unique.push(item);
  }
  return { items: unique, errors };
}

export function summarizeTestResults(results: readonly TestResult[]) {
  const validated = validResults(results);
  const deduplicated = deduplicateTestResults(validated.items);
  const items = deduplicated.items;
  const errors = [...validated.errors, ...deduplicated.errors];
  const passed = items.filter((item) => item.status === "passed").length;
  const failed = items.filter((item) => item.status === "failed").length;
  const skipped = items.filter((item) => item.status === "skipped").length;
  return {
    total: items.length, passed, failed, skipped,
    successRate: items.length ? passed / items.length : 0,
    averageDurationMs: items.length ? averageDuration(items) : 0,
    errors,
  };
}

export function groupRegressionFailures(results: readonly TestResult[]) {
  const validated = validResults(results);
  const { items } = deduplicateTestResults(validated.items);
  const groups = new Map<string, string[]>();
  for (const item of items) {
    if (item.status !== "failed") continue;
    const key = item.failureKey || "unclassified";
    groups.set(key, [...(groups.get(key) ?? []), item.testId]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b))
    .map(([failureKey, testIds]) => ({ failureKey, testIds: [...testIds].sort(), count: testIds.length }));
}


export type TestPlan = Readonly<{ name: string; cases: readonly TestCase[] }>;

/** Compares recorded results with a plan; it does not execute commands or tests. */
export function evaluateTestPlan(plan: unknown, results: readonly TestResult[]) {
  const validPlan = isRecord(plan);
  const normalizedPlan = createTestPlan(
    validPlan && typeof plan.name === "string" ? plan.name : "",
    validPlan && Array.isArray(plan.cases) ? plan.cases as TestCase[] : [],
  );
  const { items, errors: resultErrors } = validResults(results);
  const caseIds = new Set(normalizedPlan.cases.map((item) => item.id));
  const seenResults = new Set<string>();
  const accepted: ValidTestResult[] = [];
  const duplicateResultIds: string[] = [];
  const unknownResultIds: string[] = [];

  for (const item of items) {
    if (!caseIds.has(item.testId)) {
      unknownResultIds.push(item.testId);
      continue;
    }
    if (seenResults.has(item.testId)) {
      duplicateResultIds.push(item.testId);
      continue;
    }
    seenResults.add(item.testId);
    accepted.push(item);
  }

  const resultById = new Map(accepted.map((item) => [item.testId, item]));
  const missingRequired = normalizedPlan.cases
    .filter((item) => item.required && (!resultById.has(item.id) || resultById.get(item.id)?.status === "skipped"))
    .map((item) => item.id);
  const missingOptional = normalizedPlan.cases
    .filter((item) => !item.required && (!resultById.has(item.id) || resultById.get(item.id)?.status === "skipped"))
    .map((item) => item.id);
  const summary = summarizeTestResults(accepted);
  const errors = [
    ...(!validPlan || !Array.isArray(plan.cases) ? ["Test plan must contain a name and cases array."] : []),
    ...normalizedPlan.errors,
    ...resultErrors,
    ...unknownResultIds.map((id) => `Result references unknown test case: ${id}`),
    ...duplicateResultIds.map((id) => `Duplicate result for test case: ${id}`),
  ];
  const status = summary.failed > 0
    ? "failed" as const
    : errors.length > 0 || missingRequired.length > 0
      ? "incomplete" as const
      : "passed" as const;

  return {
    status,
    planName: normalizedPlan.name,
    planned: normalizedPlan.cases.length,
    required: normalizedPlan.cases.filter((item) => item.required).length,
    recorded: accepted.length,
    missingRequired,
    missingOptional,
    unknownResultIds: [...new Set(unknownResultIds)],
    duplicateResultIds: [...new Set(duplicateResultIds)],
    summary,
    results: accepted.map((item) => ({
      testId: item.testId,
      status: item.status,
      durationMs: item.durationMs,
      recordedAt: item.recordedAt,
      ...(item.failureKey ? { failureKey: item.failureKey } : {}),
      ...(item.command ? { command: item.command } : {}),
      ...(item.evidence ? { evidence: [...item.evidence] } : {}),
    })),
    errors,
  };
}
