/**
 * KSI Test Engineer contracts.
 * Model output is a test plan only. Execution evidence is accepted only after
 * a trusted KS-BT verifier validates the runner's signed evidence manifest.
 */
export type TestCaseCategory = "positive" | "negative" | "regression" | "boundary" | "security";
export type TestEngineerTestCase = Readonly<{
  id: string;
  category: TestCaseCategory;
  target: string;
  expected: string;
}>;
export type TestEngineerPlan = Readonly<{
  summary: string;
  testCases: readonly TestEngineerTestCase[];
}>;

export type TestExecutionResult = Readonly<{
  repository: string;
  headSha: string;
  platform: "node" | "android-gradle" | "python" | "go" | "rust";
  status: "passed" | "failed" | "timed_out" | "cancelled";
  testCount: number;
  passed: number;
  failed: number;
  skipped: number;
  durationMs: number;
  evidenceRefs: readonly string[];
  attestation: Readonly<{
    keyId: string;
    manifestSha256: string;
    signature: string;
  }>;
}>;

export type VerifiedTestExecution = Readonly<TestExecutionResult & {
  trust: "attested";
}>;

export type TestEvidenceVerifier = (
  result: TestExecutionResult,
  expected: Readonly<{ repository: string; headSha: string }>,
) => Promise<boolean>;

const REPOSITORY = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const SECRET = /(?:api[_-]?key|secret|password|authorization|access[_-]?token|refresh[_-]?token|credential)\s*[:=]\s*\S+|\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{12,})\b|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
const CATEGORIES = new Set<TestCaseCategory>(["positive", "negative", "regression", "boundary", "security"]);
const PLATFORMS = new Set(["node", "android-gradle", "python", "go", "rust"]);
const STATUSES = new Set(["passed", "failed", "timed_out", "cancelled"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key)) &&
    keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
}

function isSafeEvidenceReference(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 512 || SECRET.test(value) ||
      Array.from(value).some(character => {
        const code = character.charCodeAt(0);
        return code <= 32 || code === 127 || character === "\\" || character === "<" || character === ">";
      })) return false;
  try {
    const url = new URL(value);
    if (url.username || url.password || !url.hostname) return false;
    if (url.protocol === "https:") return true;
    return url.protocol === "artifact:" &&
      !url.pathname.split("/").some(segment => segment === "." || segment === "..");
  } catch {
    return false;
  }
}

export function parseTestEngineerPlan(text: string): TestEngineerPlan {
  if (typeof text !== "string" || !text.trim() || new TextEncoder().encode(text).byteLength > 16_000) {
    throw new Error("Plano de testes vazio ou acima do limite permitido.");
  }
  let value: unknown;
  try { value = JSON.parse(text); } catch {
    throw new Error("O Test Engineer não retornou um plano no formato JSON exigido.");
  }
  if (!isRecord(value) || !hasExactKeys(value, ["summary", "testCases"]) ||
      typeof value.summary !== "string" || !value.summary.trim() ||
      value.summary.length > 2_000 || SECRET.test(value.summary) ||
      !Array.isArray(value.testCases) || value.testCases.length < 1 || value.testCases.length > 20) {
    throw new Error("O plano do Test Engineer possui estrutura inválida.");
  }
  const ids = new Set<string>();
  const testCases = value.testCases.map((candidate, index) => {
    if (!isRecord(candidate) || !hasExactKeys(candidate, ["id", "category", "target", "expected"]) ||
        typeof candidate.id !== "string" || !/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(candidate.id) ||
        ids.has(candidate.id) || typeof candidate.category !== "string" ||
        !CATEGORIES.has(candidate.category as TestCaseCategory) ||
        typeof candidate.target !== "string" || !candidate.target.trim() || candidate.target.length > 240 ||
        typeof candidate.expected !== "string" || !candidate.expected.trim() || candidate.expected.length > 500 ||
        SECRET.test(candidate.target) || SECRET.test(candidate.expected)) {
      throw new Error("O caso de teste " + (index + 1) + " possui campos inválidos ou conteúdo sensível.");
    }
    ids.add(candidate.id);
    return Object.freeze({
      id: candidate.id,
      category: candidate.category as TestCaseCategory,
      target: candidate.target.trim(),
      expected: candidate.expected.trim(),
    });
  });
  return Object.freeze({ summary: value.summary.trim(), testCases: Object.freeze(testCases) });
}

/**
 * The verifier is deliberately injected by the trusted KS-BT service.
 * Console summaries and unverified runner responses cannot become trusted evidence.
 */
export async function validateTestExecutionResult(
  value: unknown,
  expected: Readonly<{ repository: string; headSha: string }>,
  verifyAttestation?: TestEvidenceVerifier,
): Promise<VerifiedTestExecution> {
  if (!verifyAttestation) throw new Error("A verificação criptográfica da evidência KS-BT não está disponível.");
  if (!REPOSITORY.test(expected.repository) || expected.repository.split("/").some(part => part === "." || part === "..") || !SHA.test(expected.headSha)) {
    throw new Error("A identidade esperada do repositório ou SHA é inválida.");
  }
  if (!isRecord(value)) throw new Error("O resultado do runner precisa ser um objeto.");
  const result = value as Record<string, unknown>;
  if (result.repository !== expected.repository || result.headSha !== expected.headSha) {
    throw new Error("A evidência do runner não corresponde ao repositório e SHA solicitados.");
  }
  if (typeof result.platform !== "string" || !PLATFORMS.has(result.platform) ||
      typeof result.status !== "string" || !STATUSES.has(result.status)) {
    throw new Error("Plataforma ou estado do runner inválido.");
  }
  for (const field of ["testCount", "passed", "failed", "skipped", "durationMs"] as const) {
    if (!Number.isSafeInteger(result[field]) || (result[field] as number) < 0) {
      throw new Error("O campo " + field + " precisa ser um inteiro não negativo.");
    }
  }
  const testCount = result.testCount as number;
  const passed = result.passed as number;
  const failed = result.failed as number;
  const skipped = result.skipped as number;
  const durationMs = result.durationMs as number;
  if (testCount < 1 || testCount > 1_000_000 || passed + failed + skipped !== testCount ||
      durationMs > 1_800_000) {
    throw new Error("As contagens ou a duração do runner são inconsistentes.");
  }
  if (result.status === "passed" && (failed !== 0 || passed < 1)) {
    throw new Error("Um runner com falhas não pode declarar status passed.");
  }
  if (result.status === "failed" && failed === 0) {
    throw new Error("Um runner failed precisa apresentar ao menos uma falha.");
  }
  if (!Array.isArray(result.evidenceRefs) || result.evidenceRefs.length < 1 ||
      result.evidenceRefs.length > 100 ||
      !result.evidenceRefs.every(isSafeEvidenceReference)) {
    throw new Error("As referências de evidência são inválidas ou inseguras.");
  }
  if (!isRecord(result.attestation) ||
      typeof result.attestation.keyId !== "string" || !/^[A-Za-z0-9._-]{1,100}$/.test(result.attestation.keyId) ||
      typeof result.attestation.manifestSha256 !== "string" || !DIGEST.test(result.attestation.manifestSha256) ||
      typeof result.attestation.signature !== "string" || !/^[A-Za-z0-9+/_=-]{16,2048}$/.test(result.attestation.signature)) {
    throw new Error("O manifesto assinado de evidências KS-BT está ausente ou inválido.");
  }
  const normalized = {
    repository: result.repository,
    headSha: result.headSha,
    platform: result.platform as TestExecutionResult["platform"],
    status: result.status as TestExecutionResult["status"],
    testCount, passed, failed, skipped, durationMs,
    evidenceRefs: Object.freeze([...(result.evidenceRefs as string[])]),
    attestation: Object.freeze({
      keyId: result.attestation.keyId,
      manifestSha256: result.attestation.manifestSha256,
      signature: result.attestation.signature,
    }),
  } satisfies TestExecutionResult;
  let verified = false;
  try { verified = await verifyAttestation(normalized, expected); } catch {
    verified = false;
  }
  if (!verified) throw new Error("A assinatura da evidência KS-BT não foi validada pelo verificador confiável.");
  return Object.freeze({ ...normalized, trust: "attested" as const });
}
