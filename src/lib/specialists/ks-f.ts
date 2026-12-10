export type RepositoryVisibility = "private" | "public";
export type RepositoryFile = Readonly<{ path: string; content: string }>;
export type RepositorySnapshot = Readonly<{ name: string; defaultBranch: string; visibility: RepositoryVisibility; files: readonly RepositoryFile[] }>;
export type CommitPlan = Readonly<{ message: string; branch: string; files: readonly { path: string; content: string; bytes: number }[]; totalBytes: number; requiresOwnerApproval: true }>;
const REPO_NAME = /^[a-zA-Z0-9](?:[a-zA-Z0-9._-]{0,98}[a-zA-Z0-9])?$/;
const REF_NAME = /^(?![./])(?!.*\.\.)(?!.*[ ~^:?*\[\\])(?!.*\.lock$)[A-Za-z0-9._/-]{1,120}$/;
export function validateRepositoryName(name: string): boolean { return REPO_NAME.test(name) && !name.endsWith(".git"); }
export function validateGitRefName(ref: string): boolean {
  return REF_NAME.test(ref) && !ref.endsWith("/") && !ref.endsWith(".") && !ref.includes("//") && !ref.includes("@{") && !ref.split("/").some(part => part.startsWith("."));
}
export function validateRepositoryPath(path: string): boolean {
  return !!path && path.length <= 240 && !path.startsWith("/") && !path.startsWith("\\") && !/^[A-Za-z]:/.test(path) && !path.includes("\\") && !path.includes("\0") && path.split("/").every(part => part !== "" && part !== "." && part !== "..");
}
export function validateRepositorySnapshot(snapshot: RepositorySnapshot) {
  const errors: string[] = [];
  if (!validateRepositoryName(snapshot.name)) errors.push("Invalid repository name.");
  if (!validateGitRefName(snapshot.defaultBranch)) errors.push("Invalid default branch name.");
  if (!["private", "public"].includes(snapshot.visibility)) errors.push("Invalid repository visibility.");
  const paths = snapshot.files.map(file => file.path);
  if (paths.some(path => !validateRepositoryPath(path))) errors.push("Repository contains an unsafe path.");
  if (new Set(paths).size !== paths.length) errors.push("Repository contains duplicate paths.");
  return { valid: errors.length === 0, errors, fileCount: snapshot.files.length };
}
export function createCommitPlan(input: { message: string; branch: string; files: readonly RepositoryFile[]; maxFiles?: number; maxBytes?: number }): CommitPlan {
  if (!input.message.trim() || input.message.length > 200) throw new Error("Commit message must contain 1–200 characters.");
  if (!validateGitRefName(input.branch)) throw new Error("Invalid Git branch name.");
  const maxFiles = input.maxFiles ?? 50, maxBytes = input.maxBytes ?? 1024 * 1024;
  if (!Number.isInteger(maxFiles) || maxFiles < 1 || !Number.isInteger(maxBytes) || maxBytes < 1) throw new Error("Commit limits are invalid.");
  if (input.files.length === 0 || input.files.length > maxFiles) throw new Error("Commit file count is outside the allowed range.");
  const seen = new Set<string>(); let totalBytes = 0;
  const files = input.files.map(file => {
    if (!validateRepositoryPath(file.path)) throw new Error(`Unsafe repository path: ${file.path}`);
    if (seen.has(file.path)) throw new Error(`Duplicate repository path: ${file.path}`);
    seen.add(file.path);
    const bytes = new TextEncoder().encode(file.content).length; totalBytes += bytes;
    return { path: file.path, content: file.content, bytes };
  });
  if (totalBytes > maxBytes) throw new Error("Commit exceeds the configured byte limit.");
  return { message: input.message.trim(), branch: input.branch, files, totalBytes, requiresOwnerApproval: true };
}
export function compareRepositoryFiles(before: readonly RepositoryFile[], after: readonly RepositoryFile[]) {
  const left = new Map(before.map(file => [file.path, file.content]));
  const right = new Map(after.map(file => [file.path, file.content]));
  const added = [...right.keys()].filter(path => !left.has(path)).sort();
  const removed = [...left.keys()].filter(path => !right.has(path)).sort();
  const modified = [...right.keys()].filter(path => left.has(path) && left.get(path) !== right.get(path)).sort();
  return { added, removed, modified, unchanged: [...right.keys()].filter(path => left.get(path) === right.get(path)).sort(), changedCount: added.length + removed.length + modified.length };
}
export function planBranchCreation(input: { name: string; baseCommit: string }) {
  if (!validateGitRefName(input.name)) throw new Error("Invalid branch name.");
  if (!/^[a-f0-9]{7,64}$/i.test(input.baseCommit)) throw new Error("Base commit must be a full or abbreviated hexadecimal SHA.");
  return { name: input.name, baseCommit: input.baseCommit.toLowerCase(), requiresOwnerApproval: true as const, execution: "adapter-required" as const };
}
export type GitRepositoryAdapter = Readonly<{
  readSnapshot: (repository: string, ref: string) => Promise<RepositorySnapshot>;
  createBranch: (repository: string, name: string, baseCommit: string) => Promise<void>;
  applyCommit: (repository: string, plan: CommitPlan) => Promise<{ commitSha: string }>;
}>;
/** KS-F defines a provider-neutral Git adapter contract; no shell, network or repository writes are performed by this core. */
export function authorizeRepositoryWrite(plan: CommitPlan, context: { repository: string; permissions: readonly string[]; ownerApproved: boolean }) {
  return validateRepositoryName(context.repository) && context.permissions.includes("repository:write") && plan.requiresOwnerApproval && context.ownerApproved;
}
