export type RepositoryVisibility = "private" | "public";
export type RepositoryFile = Readonly<{ path: string; content: string }>;
export type RepositorySnapshot = Readonly<{ name: string; defaultBranch: string; visibility: RepositoryVisibility; files: readonly RepositoryFile[] }>;
export type CommitPlan = Readonly<{ message: string; branch: string; files: readonly { path: string; content: string; bytes: number }[]; totalBytes: number; requiresOwnerApproval: true }>;

const REPO_NAME = /^[a-zA-Z0-9](?:[a-zA-Z0-9._-]{0,98}[a-zA-Z0-9])?$/;
const REF_FORBIDDEN = /[\x00-\x20\x7f~^:?*\\[]/;
export function validateRepositoryName(name: string): boolean {
  return typeof name === "string" && REPO_NAME.test(name) && !name.endsWith(".git");
}
export function validateGitRefName(ref: string): boolean {
  if (typeof ref !== "string" || !ref || ref === "@" || ref.length > 120 || REF_FORBIDDEN.test(ref)) return false;
  return !ref.startsWith("/") && !ref.endsWith("/") && !ref.endsWith(".") &&
    !ref.includes("//") && !ref.includes("..") && !ref.includes("@{") &&
    !ref.endsWith(".lock") && !ref.split("/").some(part => part.startsWith("."));
}
export function validateRepositoryPath(path: string): boolean {
  if (typeof path !== "string" || !path || path.length > 240 || /[\x00-\x1f\x7f]/.test(path)) return false;
  if (path.startsWith("/") || path.startsWith("\\") || /^[A-Za-z]:/.test(path) || path.includes("\\") || path.includes(":")) return false;
  const segments = path.split("/");
  return segments.every(part => part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git");
}
export function validateRepositorySnapshot(snapshot: RepositorySnapshot) {
  const errors: string[] = [];
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return { valid: false, errors: ["A repository snapshot is required."], fileCount: 0 };
  }
  if (!validateRepositoryName(snapshot.name)) errors.push("Invalid repository name.");
  if (!validateGitRefName(snapshot.defaultBranch)) errors.push("Invalid default branch name.");
  if (snapshot.visibility !== "private" && snapshot.visibility !== "public") errors.push("Invalid repository visibility.");
  if (!Array.isArray(snapshot.files)) {
    errors.push("Repository files must be an array.");
    return { valid: false, errors, fileCount: 0 };
  }
  const paths = snapshot.files.map(file => file && typeof file === "object" ? file.path : "");
  if (snapshot.files.some(file => !file || typeof file !== "object" || !validateRepositoryPath(file.path) || typeof file.content !== "string")) {
    errors.push("Repository contains an invalid file or unsafe path.");
  }
  if (new Set(paths).size !== paths.length) errors.push("Repository contains duplicate paths.");
  return { valid: errors.length === 0, errors, fileCount: snapshot.files.length };
}
export function createCommitPlan(input: { message: string; branch: string; files: readonly RepositoryFile[]; maxFiles?: number; maxBytes?: number }): CommitPlan {
  if (!input || typeof input !== "object" || typeof input.message !== "string" || !input.message.trim() || input.message.trim().length > 200) {
    throw new Error("Commit message must contain 1–200 characters.");
  }
  if (!validateGitRefName(input.branch)) throw new Error("Invalid Git branch name.");
  const maxFiles = input.maxFiles ?? 50, maxBytes = input.maxBytes ?? 1024 * 1024;
  if (!Number.isInteger(maxFiles) || maxFiles < 1 || maxFiles > 500 || !Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > 10 * 1024 * 1024) {
    throw new Error("Commit limits must be between 1 and 500 files and 1 byte and 10 MiB.");
  }
  if (!Array.isArray(input.files) || input.files.length === 0 || input.files.length > maxFiles) throw new Error("Commit file count is outside the allowed range.");
  const seen = new Set<string>(); let totalBytes = 0;
  const files = input.files.map(file => {
    if (!file || typeof file !== "object" || !validateRepositoryPath(file.path) || typeof file.content !== "string") {
      throw new Error("Commit contains an invalid file or unsafe path.");
    }
    if (seen.has(file.path)) throw new Error(`Duplicate repository path: ${file.path}`);
    seen.add(file.path);
    const bytes = new TextEncoder().encode(file.content).length;
    totalBytes += bytes;
    if (totalBytes > maxBytes) throw new Error("Commit exceeds the configured byte limit.");
    return { path: file.path, content: file.content, bytes };
  });
  return { message: input.message.trim(), branch: input.branch, files, totalBytes, requiresOwnerApproval: true };
}
export function compareRepositoryFiles(before: readonly RepositoryFile[], after: readonly RepositoryFile[]) {
  if (!Array.isArray(before) || !Array.isArray(after)) throw new Error("Repository snapshots must be arrays.");
  const validate = (files: readonly RepositoryFile[]) => {
    const seen = new Set<string>();
    for (const file of files) {
      if (!file || typeof file !== "object" || !validateRepositoryPath(file.path) || typeof file.content !== "string" || seen.has(file.path)) {
        throw new Error("Repository snapshot contains an invalid or duplicate file.");
      }
      seen.add(file.path);
    }
  };
  validate(before); validate(after);
  const left = new Map(before.map(file => [file.path, file.content]));
  const right = new Map(after.map(file => [file.path, file.content]));
  const added = [...right.keys()].filter(path => !left.has(path)).sort();
  const removed = [...left.keys()].filter(path => !right.has(path)).sort();
  const modified = [...right.keys()].filter(path => left.has(path) && left.get(path) !== right.get(path)).sort();
  return { added, removed, modified, unchanged: [...right.keys()].filter(path => left.get(path) === right.get(path)).sort(), changedCount: added.length + removed.length + modified.length };
}
export function planBranchCreation(input: { name: string; baseCommit: string }) {
  if (!input || typeof input !== "object" || !validateGitRefName(input.name)) throw new Error("Invalid branch name.");
  if (typeof input.baseCommit !== "string" || !/^[a-f0-9]{40}$/i.test(input.baseCommit)) throw new Error("Base commit must be a full 40-character hexadecimal SHA.");
  return { name: input.name, baseCommit: input.baseCommit.toLowerCase(), requiresOwnerApproval: true as const, execution: "adapter-required" as const };
}
export type GitRepositoryAdapter = Readonly<{
  readSnapshot: (repository: string, ref: string) => Promise<RepositorySnapshot>;
  createBranch: (repository: string, name: string, baseCommit: string) => Promise<void>;
  applyCommit: (repository: string, plan: CommitPlan) => Promise<{ commitSha: string }>;
}>;
/** KS-F defines a provider-neutral Git adapter contract; no shell, network or repository writes are performed by this core. */
export function authorizeRepositoryWrite(plan: CommitPlan, context: { repository: string; permissions: readonly string[]; ownerApproved: boolean }) {
  return !!plan && !!context && validateRepositoryName(context.repository) &&
    Array.isArray(context.permissions) && context.permissions.includes("repository:write") &&
    plan.requiresOwnerApproval === true && context.ownerApproved === true;
}
