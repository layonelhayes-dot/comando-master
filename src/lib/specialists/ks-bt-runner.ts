import { redactSecurityText } from "./ks-s";

export type RunnerPlatform = "node" | "android-gradle" | "python" | "go" | "rust";
export type RunnerPhase = "install" | "test" | "build";
export type RunnerCommand = Readonly<{
  phase: RunnerPhase;
  executable: string;
  args: readonly string[];
}>;
export type IsolatedRunnerPlan = Readonly<{
  version: 1;
  repository: string;
  headSha: string;
  platform: RunnerPlatform;
  commands: readonly RunnerCommand[];
  sandbox: Readonly<{
    required: true;
    checkout: "disposable";
    credentials: "none";
    network: "none";
    filesystem: "workspace-only";
    timeoutSeconds: 1800;
    maxMemoryMb: 4096;
  }>;
}>;

const REPOSITORY = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const SHA = /^[0-9a-f]{40}$/;
const MAX_FILES = 20_000;
const MAX_PATH = 500;

function validFilePaths(paths: readonly string[]): string[] {
  if (!Array.isArray(paths) || paths.length > MAX_FILES) return ["Runner file list is invalid or too large."];
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const path of paths) {
    if (typeof path !== "string" || !path || path.length > MAX_PATH || path.startsWith("/")
      || path.includes("\\") || path.split("/").some(part => part === ".." || part === "." || part === "")) {
      errors.push("Runner file list contains an unsafe path.");
      continue;
    }
    const key = path.normalize("NFC").toLowerCase();
    if (seen.has(key)) errors.push("Runner file list contains duplicate or case-colliding paths.");
    seen.add(key);
  }
  return errors;
}

export function createIsolatedRunnerPlan(input: {
  repository: unknown;
  headSha: unknown;
  paths: readonly string[];
}): { plan?: IsolatedRunnerPlan; errors: string[] } {
  const errors = validFilePaths(input.paths);
  const repository = typeof input.repository === "string" ? input.repository.trim() : "";
  const headSha = typeof input.headSha === "string" ? input.headSha.toLowerCase() : "";
  if (!REPOSITORY.test(repository) || repository.split("/").some(part => part === "." || part === "..")) {
    errors.push("Runner requires a valid owner/repository identifier.");
  }
  if (!SHA.test(headSha)) errors.push("Runner requires the exact 40-character Git commit SHA.");
  if (errors.length) return { errors };

  const paths = new Set(input.paths);
  let platform: RunnerPlatform;
  let commands: RunnerCommand[];
  if (paths.has("package.json")) {
    platform = "node";
    if (paths.has("package-lock.json")) {
      commands = [
        { phase: "install", executable: "npm", args: ["ci", "--offline", "--ignore-scripts", "--no-audit", "--no-fund"] },
        { phase: "test", executable: "npm", args: ["test"] },
        { phase: "build", executable: "npm", args: ["run", "build", "--if-present"] },
      ];
    } else if (paths.has("pnpm-lock.yaml")) {
      commands = [
        { phase: "install", executable: "pnpm", args: ["install", "--frozen-lockfile", "--ignore-scripts", "--offline"] },
        { phase: "test", executable: "pnpm", args: ["test"] },
        { phase: "build", executable: "pnpm", args: ["run", "build", "--if-present"] },
      ];
    } else if (paths.has("yarn.lock")) {
      commands = [
        { phase: "install", executable: "yarn", args: ["install", "--immutable", "--mode=skip-builds", "--offline"] },
        { phase: "test", executable: "yarn", args: ["test"] },
        { phase: "build", executable: "yarn", args: ["run", "build"] },
      ];
    } else if (paths.has("bun.lock") || paths.has("bun.lockb")) {
      commands = [
        { phase: "install", executable: "bun", args: ["install", "--frozen-lockfile", "--ignore-scripts", "--offline"] },
        { phase: "test", executable: "bun", args: ["test"] },
        { phase: "build", executable: "bun", args: ["run", "build"] },
      ];
    } else {
      errors.push("Node runner requires a committed package-manager lockfile.");
      return { errors };
    }
  } else if (paths.has("gradlew") || paths.has("gradlew.bat")) {
    platform = "android-gradle";
    const executable = paths.has("gradlew") ? "./gradlew" : "gradlew.bat";
    commands = [
      { phase: "test", executable, args: ["test", "--offline"] },
      { phase: "build", executable, args: ["assembleDebug", "--offline"] },
    ];
  } else if (paths.has("go.mod")) {
    platform = "go";
    commands = [
      { phase: "test", executable: "go", args: ["test", "-mod=readonly", "./..."] },
      { phase: "build", executable: "go", args: ["build", "-mod=readonly", "./..."] },
    ];
  } else if (paths.has("Cargo.toml")) {
    platform = "rust";
    if (!paths.has("Cargo.lock")) {
      errors.push("Rust runner requires Cargo.lock for reproducible dependency resolution.");
      return { errors };
    }
    commands = [
      { phase: "test", executable: "cargo", args: ["test", "--locked", "--offline"] },
      { phase: "build", executable: "cargo", args: ["build", "--locked", "--offline"] },
    ];
  } else if (paths.has("pyproject.toml") || paths.has("requirements.txt")) {
    platform = "python";
    commands = [
      { phase: "test", executable: "python", args: ["-m", "pytest"] },
      { phase: "build", executable: "python", args: ["-m", "compileall", "-q", "."] },
    ];
  } else {
    return { errors: ["No supported, lockfile-backed project build profile was detected."] };
  }

  return {
    plan: Object.freeze({
      version: 1,
      repository,
      headSha,
      platform,
      commands: Object.freeze(commands.map(command => Object.freeze({
        ...command,
        args: Object.freeze([...command.args]),
      }))),
      sandbox: Object.freeze({
        required: true,
        checkout: "disposable",
        credentials: "none",
        network: "restricted",
        filesystem: "workspace-only",
        timeoutSeconds: 1800,
        maxMemoryMb: 4096,
      }),
    }),
    errors: [],
  };
}

export type IsolatedRunnerResult = Readonly<{
  repository: string;
  headSha: string;
  platform: RunnerPlatform;
  status: "passed" | "failed" | "cancelled";
  testCount: number;
  passed: number;
  failed: number;
  skipped: number;
  durationMs: number;
  evidenceRefs: readonly string[];
}>;

export function validateIsolatedRunnerResult(value: unknown, expected: {
  repository: string;
  headSha: string;
}): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return ["Runner result must be an object."];
  const result = value as Record<string, unknown>;
  const errors: string[] = [];
  if (result.repository !== expected.repository) errors.push("Runner result repository does not match the requested project.");
  if (result.headSha !== expected.headSha || typeof result.headSha !== "string" || !SHA.test(result.headSha)) {
    errors.push("Runner result commit SHA does not match the requested immutable revision.");
  }
  if (!["node", "android-gradle", "python", "go", "rust"].includes(String(result.platform))) errors.push("Runner result platform is unsupported.");
  if (!["passed", "failed", "cancelled"].includes(String(result.status))) errors.push("Runner result status is invalid.");
  for (const field of ["testCount", "passed", "failed", "skipped", "durationMs"] as const) {
    if (!Number.isSafeInteger(result[field]) || (result[field] as number) < 0) errors.push(`Runner result ${field} must be a non-negative safe integer.`);
  }
  const testCount = result.testCount;
  const passed = result.passed;
  const failed = result.failed;
  const skipped = result.skipped;
  if (typeof testCount === "number" && typeof passed === "number"
    && typeof failed === "number" && typeof skipped === "number"
    && passed + failed + skipped > testCount) {
    errors.push("Runner result counts exceed the reported total.");
  }
  if (!Array.isArray(result.evidenceRefs) || result.evidenceRefs.length > 100
    || !result.evidenceRefs.every(ref => typeof ref === "string" && ref.length > 0 && ref.length <= 512)) {
    errors.push("Runner evidence references are invalid or exceed the 100-item limit.");
  }
  if (result.status === "passed" && (
    typeof failed !== "number" || typeof testCount !== "number"
    || typeof passed !== "number" || typeof skipped !== "number"
    || failed !== 0 || testCount !== passed + skipped
  )) {
    errors.push("A passed runner result must account for every test and contain no failures.");
  }
  if (result.status === "passed" && (
    testCount === 0 || !Array.isArray(result.evidenceRefs) || result.evidenceRefs.length === 0
  )) {
    errors.push("A passed runner result must include executed tests and at least one evidence reference.");
  }
  return errors;
}


export type DeliveryGateInput = Readonly<{
  repository: string;
  headSha: string;
  build: Readonly<{ repository: string; headSha: string; status: "passed" | "failed"; artifactRefs: readonly string[] }>;
  tests: IsolatedRunnerResult;
  security: Readonly<{
    repository: string;
    headSha: string;
    status: "passed" | "failed";
    criticalFindings: number;
    highFindings: number;
    evidenceRefs: readonly string[];
  }>;
}>;

export type DeliveryGateResult = Readonly<{
  status: "ready" | "blocked";
  repository: string;
  headSha: string;
  reasons: readonly string[];
  evidenceRefs: readonly string[];
}>;

/**
 * Evaluates whether immutable build, test and security evidence is sufficient
 * to permit a later release review. This is a policy gate, not a runner,
 * deployment, approval, or release operation.
 */
export function evaluateDeliveryGate(input: unknown): DeliveryGateResult {
  const blocked = (repository: string, headSha: string, reasons: string[], evidenceRefs: string[] = []): DeliveryGateResult => ({
    status: "blocked",
    repository,
    headSha,
    reasons,
    evidenceRefs: [...new Set(evidenceRefs.map(ref => redactSecurityText(ref).slice(0, 512)))].slice(0, 300),
  });
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return blocked("", "", ["Delivery gate input must be an object."]);
  }
  const value = input as Record<string, unknown>;
  const repository = typeof value.repository === "string" ? value.repository : "";
  const headSha = typeof value.headSha === "string" ? value.headSha.toLowerCase() : "";
  const reasons: string[] = [];
  if (!REPOSITORY.test(repository)) reasons.push("Delivery gate requires a valid owner/repository identifier.");
  if (!SHA.test(headSha)) reasons.push("Delivery gate requires the exact 40-character commit SHA.");
  const build = value.build && typeof value.build === "object" && !Array.isArray(value.build)
    ? value.build as Record<string, unknown> : {};
  const tests = value.tests && typeof value.tests === "object" && !Array.isArray(value.tests)
    ? value.tests as Record<string, unknown> : {};
  const security = value.security && typeof value.security === "object" && !Array.isArray(value.security)
    ? value.security as Record<string, unknown> : {};
  for (const [label, evidence] of [["Build", build], ["Test", tests], ["Security", security]] as const) {
    if (evidence.repository !== repository) reasons.push(`${label} evidence repository does not match the requested project.`);
    if (typeof evidence.headSha !== "string" || evidence.headSha.toLowerCase() !== headSha || !SHA.test(evidence.headSha)) {
      reasons.push(`${label} evidence commit SHA does not match the requested immutable revision.`);
    }
  }
  if (build.status !== "passed") reasons.push("Build evidence is not successful.");
  if (!Array.isArray(build.artifactRefs) || build.artifactRefs.length === 0 || build.artifactRefs.length > 100
    || !build.artifactRefs.every(ref => typeof ref === "string" && ref.trim().length > 0 && ref.length <= 512)) {
    reasons.push("Build evidence must include 1–100 valid artifact references.");
  }
  reasons.push(...validateIsolatedRunnerResult(tests, { repository, headSha }));
  if (tests.status !== "passed") reasons.push("KS-BT test execution did not pass.");
  if (security.status !== "passed") reasons.push("KS-S security evidence is not successful.");
  for (const field of ["criticalFindings", "highFindings"] as const) {
    if (!Number.isSafeInteger(security[field]) || (security[field] as number) < 0) {
      reasons.push(`Security ${field} must be a non-negative safe integer.`);
    } else if (security[field] !== 0) {
      reasons.push(`Security evidence contains unresolved ${field === "criticalFindings" ? "critical" : "high"} findings.`);
    }
  }
  if (!Array.isArray(security.evidenceRefs) || security.evidenceRefs.length === 0 || security.evidenceRefs.length > 100
    || !security.evidenceRefs.every(ref => typeof ref === "string" && ref.trim().length > 0 && ref.length <= 512)) {
    reasons.push("Security evidence must include 1–100 valid evidence references.");
  }
  const refs = [
    ...(Array.isArray(build.artifactRefs) ? build.artifactRefs.filter((ref): ref is string => typeof ref === "string") : []),
    ...(Array.isArray(tests.evidenceRefs) ? tests.evidenceRefs.filter((ref): ref is string => typeof ref === "string") : []),
    ...(Array.isArray(security.evidenceRefs) ? security.evidenceRefs.filter((ref): ref is string => typeof ref === "string") : []),
  ];
  if (reasons.length) return blocked(repository, headSha, [...new Set(reasons)], refs);
  return {
    status: "ready",
    repository,
    headSha,
    reasons: [],
    evidenceRefs: [...new Set(refs.map(ref => redactSecurityText(ref).slice(0, 512)))].slice(0, 300),
  };
}
