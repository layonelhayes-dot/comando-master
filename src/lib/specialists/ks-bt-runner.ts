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
    network: "restricted";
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
        { phase: "install", executable: "npm", args: ["ci", "--ignore-scripts", "--no-audit", "--no-fund"] },
        { phase: "test", executable: "npm", args: ["test"] },
        { phase: "build", executable: "npm", args: ["run", "build", "--if-present"] },
      ];
    } else if (paths.has("pnpm-lock.yaml")) {
      commands = [
        { phase: "install", executable: "pnpm", args: ["install", "--frozen-lockfile", "--ignore-scripts"] },
        { phase: "test", executable: "pnpm", args: ["test"] },
        { phase: "build", executable: "pnpm", args: ["run", "build", "--if-present"] },
      ];
    } else if (paths.has("yarn.lock")) {
      commands = [
        { phase: "install", executable: "yarn", args: ["install", "--immutable", "--mode=skip-builds"] },
        { phase: "test", executable: "yarn", args: ["test"] },
        { phase: "build", executable: "yarn", args: ["run", "build"] },
      ];
    } else if (paths.has("bun.lock") || paths.has("bun.lockb")) {
      commands = [
        { phase: "install", executable: "bun", args: ["install", "--frozen-lockfile", "--ignore-scripts"] },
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
      { phase: "test", executable, args: ["test"] },
      { phase: "build", executable, args: ["assembleDebug"] },
    ];
  } else if (paths.has("go.mod")) {
    platform = "go";
    commands = [
      { phase: "test", executable: "go", args: ["test", "./..."] },
      { phase: "build", executable: "go", args: ["build", "./..."] },
    ];
  } else if (paths.has("Cargo.toml")) {
    platform = "rust";
    if (!paths.has("Cargo.lock")) {
      errors.push("Rust runner requires Cargo.lock for reproducible dependency resolution.");
      return { errors };
    }
    commands = [
      { phase: "test", executable: "cargo", args: ["test", "--locked"] },
      { phase: "build", executable: "cargo", args: ["build", "--locked"] },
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
