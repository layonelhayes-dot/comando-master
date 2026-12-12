import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, lstat, realpath, copyFile, chmod, writeFile, readFile, rm } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";

const execFile = promisify(execFileCallback);
const SHA = /^[a-f0-9]{40}$/;
const REPOSITORY = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_FILES = 20_000;
const MAX_BYTES = 250 * 1024 * 1024;
const BLOCKED_SEGMENTS = new Set([
  ".ssh", ".aws", ".azure", ".gcloud", ".gnupg", ".config", ".docker", ".kube",
  ".terraform", ".npm", ".netrc", ".npmrc", ".pypirc",
]);
const BLOCKED_NAMES = new Set([
  "credentials", "service-account.json", "application_default_credentials.json",
  "id_rsa", "id_ed25519", "id_ecdsa", "id_dsa", ".npmrc", ".pypirc", ".netrc",
]);
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;
const SECRET_PATTERNS = [
  /-----BEGIN ([A-Z0-9 ]*PRIVATE KEY)-----[\s\S]*?-----END \1-----/,
  /\b(?:github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,})\b/,
  /\b(?:npm_[A-Za-z0-9]{30,}|pypi-[A-Za-z0-9_-]{30,})\b/,
  /\b(?:sk_live_|sk_test_|rk_live_|rk_test_)[A-Za-z0-9]{12,}\b/,
  /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /"(?:private_key|client_secret|refresh_token|access_token|password|api[_-]?key|token)"\s*:\s*"[^"]{8,}"/i,
];

function assertSafeTrackedPath(path) {
  if (!path || path.length > 240 || /[\x00-\x1f\x7f]/.test(path)
    || path.startsWith("/") || path.includes("\\")
    || path.split("/").some(part => !part || part === "." || part === ".."
      || part.endsWith(".") || part.endsWith(" ")
      || BLOCKED_SEGMENTS.has(part.toLowerCase()) || WINDOWS_RESERVED.test(part))) {
    throw new Error("Tracked repository contains an unsafe or credential-related path.");
  }
  const name = path.split("/").at(-1).toLowerCase();
  if (name === ".env" || name.startsWith(".env.") || BLOCKED_NAMES.has(name)
    || [".pem", ".key", ".p12", ".pfx", ".jks", ".keystore", ".tfstate"].some(suffix => name.endsWith(suffix))
    || name.endsWith(".tfstate.backup")) {
    throw new Error("Tracked repository contains a credential or private-key file; sandbox checkout was refused.");
  }
}

async function runGit(sourcePath, args) {
  const { stdout } = await execFile("git", ["-C", sourcePath, ...args], {
    timeout: 15_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true,
  });
  return stdout;
}

async function assertNoSymlinkAncestors(sourceRoot, relativePath) {
  let current = sourceRoot;
  for (const segment of relativePath.split("/")) {
    current = resolve(current, segment);
    const stat = await lstat(current);
    if (stat.isSymbolicLink()) throw new Error("Tracked repository contains a symlink; sandbox staging refused.");
  }
}

export async function prepareSandboxWorkspace({
  sourcePath, workspaceRoot, repository, headSha, jobId = randomUUID(),
}) {
  if (!isAbsolute(sourcePath) || !isAbsolute(workspaceRoot)) throw new Error("Source and workspace root must be absolute paths.");
  if (!REPOSITORY.test(repository) || !SHA.test(headSha)) throw new Error("Workspace requires a valid repository and exact commit SHA.");
  if (!JOB_ID.test(jobId)) throw new Error("Workspace job ID must be a UUID v4.");
  const source = await realpath(sourcePath);
  const root = await realpath(workspaceRoot);
  const rootStat = await lstat(root);
  if (!rootStat.isDirectory() || (rootStat.mode & 0o077) !== 0) {
    throw new Error("Workspace root must be a private directory with no group or other permissions.");
  }
  const sourceStat = await lstat(source);
  if (!sourceStat.isDirectory() || sourceStat.isSymbolicLink()) throw new Error("Source checkout must be a real directory.");
  const actualSha = (await runGit(source, ["rev-parse", "HEAD"])).trim().toLowerCase();
  if (actualSha !== headSha) throw new Error("Source checkout HEAD does not match the requested immutable commit SHA.");
  const remote = (await runGit(source, ["remote", "get-url", "origin"])).trim().replace(/\.git$/i, "").toLowerCase();
  const expectedHttps = ("https://github.com/" + repository).toLowerCase();
  const expectedSsh = ("git@github.com:" + repository).toLowerCase();
  if (remote !== expectedHttps && remote !== expectedSsh) throw new Error("Source checkout origin does not match the requested GitHub repository.");
  const dirty = (await runGit(source, ["status", "--porcelain", "--untracked-files=no"])).trim();
  if (dirty) throw new Error("Source checkout has modified tracked files; sandbox staging requires a clean checkout.");
  const entries = (await runGit(source, ["ls-files", "--stage", "-z"])).split("\0").filter(Boolean);
  if (!entries.length || entries.length > MAX_FILES) throw new Error("Tracked source file count is empty or exceeds the sandbox limit.");
  const destination = resolve(root, jobId);
  if (dirname(destination) !== root) throw new Error("Invalid sandbox destination.");
  await mkdir(destination, { recursive: false, mode: 0o700 });
  await chmod(destination, 0o777);
  let copied = 0;
  let bytes = 0;
  try {
    for (const entry of entries) {
      const tab = entry.indexOf("\t");
      if (tab < 0) throw new Error("Git index entry is malformed.");
      const metadata = entry.slice(0, tab).split(" ");
      const mode = metadata[0];
      const stage = metadata[2];
      const relativePath = entry.slice(tab + 1);
      assertSafeTrackedPath(relativePath);
      if (stage !== "0") throw new Error("Unmerged Git index entries are not allowed in sandbox workspaces.");
      if (mode !== "100644" && mode !== "100755") throw new Error("Submodules, symlinks and non-regular Git entries are not allowed in sandbox workspaces.");
      await assertNoSymlinkAncestors(source, relativePath);
      const from = resolve(source, relativePath);
      const rel = relative(source, from);
      if (!rel || rel.startsWith(".." + sep) || rel === "..") throw new Error("Tracked path escapes source checkout.");
      const stat = await lstat(from);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Tracked source contains a non-regular file.");
      copied++;
      bytes += stat.size;
      if (copied > MAX_FILES || bytes > MAX_BYTES) throw new Error("Source checkout exceeds sandbox file or size limits.");
      const to = resolve(destination, relativePath);
      await mkdir(dirname(to), { recursive: true, mode: 0o777 });
      await chmod(dirname(to), 0o777);
      const fileContent = await readFile(from);
      if (SECRET_PATTERNS.some(pattern => pattern.test(fileContent.toString("utf8")))) {
        throw new Error("Tracked source contains secret-shaped material; sandbox staging refused.");
      }
      await copyFile(from, to);
      await chmod(to, mode === "100755" ? 0o777 : 0o666);
    }
    await writeFile(resolve(destination, ".ksi-runner.json"), JSON.stringify({
      repository, headSha, ready: true, stagedAt: new Date().toISOString(), fileCount: copied, bytes,
    }), { flag: "wx", mode: 0o444 });
    return { jobId, workspacePath: destination, repository, headSha, fileCount: copied, workspaceBytes: bytes };
  } catch (error) {
    await rm(destination, { recursive: true, force: true });
    throw error;
  }
}

export async function cleanupSandboxWorkspace({ workspacePath, workspaceRoot }) {
  if (!isAbsolute(workspacePath) || !isAbsolute(workspaceRoot)) throw new Error("Cleanup paths must be absolute.");
  const root = await realpath(workspaceRoot);
  const workspace = await realpath(workspacePath);
  if (dirname(workspace) !== root || !JOB_ID.test(basename(workspace))) {
    throw new Error("Refusing to clean a path outside the private UUID workspace root.");
  }
  const stat = await lstat(workspacePath);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Refusing to clean a non-directory workspace.");
  await rm(workspace, { recursive: true, force: false, maxRetries: 2, retryDelay: 100 });
  return true;
}
