export type RepositoryVisibility = "private" | "public";
export type RepositoryFile = Readonly<{ path: string; content: string }>;
export type RepositorySnapshot = Readonly<{ name: string; defaultBranch: string; visibility: RepositoryVisibility; files: readonly RepositoryFile[] }>;
export type CommitPlan = Readonly<{ message: string; branch: string; files: readonly { path: string; content: string; bytes: number }[]; totalBytes: number; requiresOwnerApproval: true }>;

const REPO_NAME = /^[a-zA-Z0-9](?:[a-zA-Z0-9._-]{0,98}[a-zA-Z0-9])?$/;
const REF_NAME = /^(?![./])(?!.*\.\.)(?!.*[ ~^:?*\[\\])(?!.*\.lock$)[A-Za-z0-9._/-]{1,120}$/;
const MAX_SNAPSHOT_FILES = 500;
const MAX_PLAN_FILES = 50;
const MAX_FILE_BYTES = 1_000_000;
const MAX_SNAPSHOT_BYTES = 10_000_000;
const MAX_PLAN_BYTES = 5 * 1024 * 1024;
const DEFAULT_PLAN_BYTES = 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function pathKey(path: string): string {
  return path.normalize("NFC").toLocaleLowerCase("en-US");
}

export function validateRepositoryName(name: string): boolean {
  return typeof name === "string" && REPO_NAME.test(name) && !name.toLowerCase().endsWith(".git");
}

export function validateGitRefName(ref: string): boolean {
  if (typeof ref !== "string") return false;
  return REF_NAME.test(ref) && !ref.endsWith("/") && !ref.endsWith(".")
    && !ref.includes("//") && !ref.includes("@{")
    && !ref.split("/").some((part) => part.startsWith(".") || part.endsWith(".lock"));
}

export function validateRepositoryPath(path: string): boolean {
  if (typeof path !== "string" || !path || path.length > 240 || /[\x00-\x1f\x7f]/.test(path)) return false;
  if (path.startsWith("/") || path.startsWith("\\") || /^[A-Za-z]:/.test(path) || path.includes("\\") || path.includes(":")) return false;
  const parts = path.split("/");
  return parts.every((part) => part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git");
}

function validateFileCollection(files: unknown, maxFiles: number, maxBytes: number) {
  const errors: string[] = [];
  if (!Array.isArray(files)) return { errors: ["Repository files must be an array."], files: [] as RepositoryFile[], totalBytes: 0 };
  if (files.length > maxFiles) errors.push(`Repository file count exceeds ${maxFiles}.`);
  const normalized: RepositoryFile[] = [];
  const paths = new Set<string>();
  let totalBytes = 0;
  for (const raw of files.slice(0, maxFiles)) {
    if (!isRecord(raw) || typeof raw.path !== "string" || typeof raw.content !== "string" || !validateRepositoryPath(raw.path)) {
      errors.push("Repository file contains an invalid path or content.");
      continue;
    }
    const key = pathKey(raw.path);
    if (paths.has(key)) errors.push("Repository contains duplicate, case-colliding or Unicode-equivalent paths.");
    paths.add(key);
    if (raw.content.length > MAX_FILE_BYTES || totalBytes > maxBytes) {
      errors.push(raw.content.length > MAX_FILE_BYTES
        ? `Repository file exceeds ${MAX_FILE_BYTES} bytes.`
        : `Repository payload exceeds ${maxBytes} bytes.`);
      continue;
    }
    const bytes = new TextEncoder().encode(raw.content).byteLength;
    if (bytes > MAX_FILE_BYTES) {
      errors.push(`Repository file exceeds ${MAX_FILE_BYTES} bytes.`);
      continue;
    }
    totalBytes += bytes;
    if (totalBytes > maxBytes) errors.push(`Repository payload exceeds ${maxBytes} bytes.`);
    normalized.push({ path: raw.path, content: raw.content });
  }
  return { errors, files: normalized, totalBytes };
}

export function validateRepositorySnapshot(snapshot: RepositorySnapshot) {
  if (!isRecord(snapshot)) return { valid: false, errors: ["Repository snapshot must be an object."], fileCount: 0, totalBytes: 0 };
  const errors: string[] = [];
  if (!validateRepositoryName(snapshot.name as string)) errors.push("Invalid repository name.");
  if (!validateGitRefName(snapshot.defaultBranch as string)) errors.push("Invalid default branch name.");
  if (snapshot.visibility !== "private" && snapshot.visibility !== "public") errors.push("Invalid repository visibility.");
  const collection = validateFileCollection(snapshot.files, MAX_SNAPSHOT_FILES, MAX_SNAPSHOT_BYTES);
  errors.push(...collection.errors);
  return { valid: errors.length === 0, errors, fileCount: collection.files.length, totalBytes: collection.totalBytes };
}

export function createCommitPlan(input: { message: string; branch: string; files: readonly RepositoryFile[]; maxFiles?: number; maxBytes?: number }): CommitPlan {
  if (!isRecord(input)) throw new Error("Commit plan input must be an object.");
  if (typeof input.message !== "string" || !input.message.trim() || input.message.length > 200) {
    throw new Error("Commit message must contain 1–200 characters.");
  }
  if (!validateGitRefName(input.branch)) throw new Error("Invalid Git branch name.");
  const maxFiles = input.maxFiles ?? MAX_PLAN_FILES;
  const maxBytes = input.maxBytes ?? DEFAULT_PLAN_BYTES;
  if (!Number.isInteger(maxFiles) || maxFiles < 1 || maxFiles > MAX_PLAN_FILES
    || !Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_PLAN_BYTES) {
    throw new Error("Commit limits are invalid or exceed the hard maximum.");
  }
  const collection = validateFileCollection(input.files, maxFiles, maxBytes);
  if (collection.errors.length) throw new Error(collection.errors.join(" "));
  if (collection.files.length === 0) throw new Error("Commit must contain at least one file.");
  const files = collection.files.map((file) => ({
    path: file.path,
    content: file.content,
    bytes: new TextEncoder().encode(file.content).byteLength,
  }));
  return { message: input.message.trim(), branch: input.branch, files, totalBytes: collection.totalBytes, requiresOwnerApproval: true };
}

export function compareRepositoryFiles(before: readonly RepositoryFile[], after: readonly RepositoryFile[]) {
  const leftCollection = validateFileCollection(before, MAX_SNAPSHOT_FILES, MAX_SNAPSHOT_BYTES);
  const rightCollection = validateFileCollection(after, MAX_SNAPSHOT_FILES, MAX_SNAPSHOT_BYTES);
  if (leftCollection.errors.length || rightCollection.errors.length) {
    throw new Error([...leftCollection.errors, ...rightCollection.errors].join(" "));
  }
  const left = new Map(leftCollection.files.map((file) => [file.path, file.content]));
  const right = new Map(rightCollection.files.map((file) => [file.path, file.content]));
  const added = [...right.keys()].filter((path) => !left.has(path)).sort();
  const removed = [...left.keys()].filter((path) => !right.has(path)).sort();
  const modified = [...right.keys()].filter((path) => left.has(path) && left.get(path) !== right.get(path)).sort();
  return {
    added, removed, modified,
    unchanged: [...right.keys()].filter((path) => left.get(path) === right.get(path)).sort(),
    changedCount: added.length + removed.length + modified.length,
  };
}

export function planBranchCreation(input: { name: string; baseCommit: string }) {
  if (!isRecord(input) || !validateGitRefName(input.name as string)) throw new Error("Invalid branch name.");
  if (typeof input.baseCommit !== "string" || !/^[a-f0-9]{7,64}$/i.test(input.baseCommit)) {
    throw new Error("Base commit must be a full or abbreviated hexadecimal SHA.");
  }
  return { name: input.name as string, baseCommit: input.baseCommit.toLowerCase(), requiresOwnerApproval: true as const, execution: "adapter-required" as const };
}

export type GitRepositoryAdapter = Readonly<{
  readSnapshot: (repository: string, ref: string) => Promise<RepositorySnapshot>;
  createBranch: (repository: string, name: string, baseCommit: string) => Promise<void>;
  applyCommit: (repository: string, plan: CommitPlan) => Promise<{ commitSha: string }>;
}>;

/** KS-F defines a provider-neutral Git adapter contract; no shell, network or repository writes are performed by this core. */
export function authorizeRepositoryWrite(plan: CommitPlan, context: { repository: string; permissions: readonly string[]; ownerApproved: boolean }) {
  if (!isRecord(plan) || !isRecord(context) || context.ownerApproved !== true || !Array.isArray(context.permissions)) return false;
  if (plan.requiresOwnerApproval !== true || typeof plan.message !== "string" || typeof plan.branch !== "string"
    || !Array.isArray(plan.files) || !Number.isSafeInteger(plan.totalBytes)) return false;
  let validated: CommitPlan;
  try {
    validated = createCommitPlan({ message: plan.message, branch: plan.branch, files: plan.files as RepositoryFile[], maxFiles: MAX_PLAN_FILES, maxBytes: MAX_PLAN_BYTES });
  } catch {
    return false;
  }
  return validated.totalBytes === plan.totalBytes
    && validateRepositoryName(context.repository as string)
    && context.permissions.includes("repository:write");
}
