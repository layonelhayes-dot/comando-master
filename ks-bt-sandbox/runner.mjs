import { spawn } from "node:child_process";
import { lstat, readFile, realpath, readdir } from "node:fs/promises";
import { basename, dirname, isAbsolute, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { parseTestSummary } from "./reports.mjs";

const SHA = /^[a-f0-9]{40}$/;
const REPOSITORY = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const IMAGE = /^[A-Za-z0-9./:_-]+@sha256:[a-f0-9]{64}$/;
const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_FILES = 20_000;
const MAX_WORKSPACE_BYTES = 250 * 1024 * 1024;
const MAX_LOG_BYTES = 64 * 1024;
const DEFAULT_TIMEOUT_MS = 30 * 60 * 1000;

const COMMANDS = Object.freeze({
  node: Object.freeze([
    ["npm", ["ci", "--offline", "--ignore-scripts", "--no-audit", "--no-fund"]],
    ["npm", ["test"]],
    ["npm", ["run", "build", "--if-present"]],
  ]),
  python: Object.freeze([
    ["python", ["-m", "pytest", "-p", "no:cacheprovider"]],
    ["python", ["-m", "compileall", "-q", "."]],
  ]),
  go: Object.freeze([
    ["go", ["test", "-mod=readonly", "./..."]],
    ["go", ["build", "-mod=readonly", "./..."]],
  ]),
  rust: Object.freeze([
    ["cargo", ["test", "--locked", "--offline"]],
    ["cargo", ["build", "--locked", "--offline"]],
  ]),
  "android-gradle": Object.freeze([
    ["./gradlew", ["test", "--offline"]],
    ["./gradlew", ["assembleDebug", "--offline"]],
  ]),
});

const COMMAND_PHASES = Object.freeze({
  node: Object.freeze(["install", "test", "build"]),
  python: Object.freeze(["test", "build"]),
  go: Object.freeze(["test", "build"]),
  rust: Object.freeze(["test", "build"]),
  "android-gradle": Object.freeze(["test", "build"]),
});

const SECRET_PATTERNS = [
  /-----BEGIN ([A-Z0-9 ]*PRIVATE KEY)-----[\s\S]*?-----END \1-----/g,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
  /\b(?:npm_[A-Za-z0-9]{30,}|pypi-[A-Za-z0-9_-]{30,})\b/g,
  /\b(?:sk_live_|sk_test_|rk_live_|rk_test_)[A-Za-z0-9]{12,}\b/g,
  /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  /\b(?:Bearer\s+)[A-Za-z0-9._~+/-]{12,}/gi,
  /\b(?:token|secret|api[_-]?key|password)=([^\s&]+)/gi,
];

export function redactRunnerOutput(value) {
  let output = String(value ?? "");
  for (const pattern of SECRET_PATTERNS) output = output.replace(pattern, "[REDACTED]");
  return output.slice(0, MAX_LOG_BYTES);
}

export function validateSandboxRequest(input, env = process.env) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Sandbox request must be an object.");
  const { repository, headSha, platform, workspacePath, image, commands } = input;
  if (typeof repository !== "string" || !REPOSITORY.test(repository) || repository.split("/").some(part => part === "." || part === "..")) throw new Error("Sandbox repository identifier is invalid.");
  if (typeof headSha !== "string" || !SHA.test(headSha)) throw new Error("Sandbox requires an exact 40-character commit SHA.");
  if (!Object.hasOwn(COMMANDS, platform)) throw new Error("Sandbox platform is not allowlisted.");
  if (typeof workspacePath !== "string" || !isAbsolute(workspacePath)) throw new Error("Sandbox workspace path must be absolute.");
  if (typeof image !== "string" || !IMAGE.test(image)) throw new Error("Sandbox image must be pinned by immutable sha256 digest.");
  const imageEnvKey = "KS_BT_" + platform.toUpperCase().replace(/-/g, "_") + "_IMAGE";
  const configuredImage = typeof env[imageEnvKey] === "string" ? env[imageEnvKey].trim() : "";
  if (!IMAGE.test(configuredImage) || configuredImage !== image) {
    throw new Error("Sandbox image must exactly match the server-configured immutable image digest for this platform.");
  }
  if (!Array.isArray(commands) || commands.length !== COMMANDS[platform].length) throw new Error("Sandbox command profile is invalid.");
  for (let i = 0; i < commands.length; i++) {
    const [executable, args] = COMMANDS[platform][i];
    if (!commands[i] || commands[i].phase !== COMMAND_PHASES[platform][i] ||
      commands[i].executable !== executable || JSON.stringify(commands[i].args) !== JSON.stringify(args)) {
      throw new Error("Sandbox command is not part of the platform allowlist.");
    }
  }
  const root = typeof env.KS_BT_WORKSPACE_ROOT === "string" ? env.KS_BT_WORKSPACE_ROOT.trim() : "";
  if (!root || !isAbsolute(root)) throw new Error("KS_BT_WORKSPACE_ROOT must be an absolute server-side path.");
  return { repository, headSha, platform, workspacePath: resolve(workspacePath), image, commands, workspaceRoot: resolve(root) };
}

async function inspectWorkspace(workspacePath, workspaceRoot, repository, headSha) {
  const root = await realpath(workspaceRoot);
  const workspace = await realpath(workspacePath);
  if (dirname(workspace) !== root || !JOB_ID.test(basename(workspace))) {
    throw new Error("Workspace must be a direct, UUID-named child of the private workspace root.");
  }
  const info = await lstat(workspacePath);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Workspace must be a real directory, not a symlink.");
  const marker = JSON.parse(await readFile(resolve(workspace, ".ksi-runner.json"), "utf8"));
  if (marker.repository !== repository || marker.headSha !== headSha || marker.ready !== true) {
    throw new Error("Trusted workspace manifest does not match the requested repository revision.");
  }
  let files = 0;
  let bytes = 0;
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.name === ".git") throw new Error("Git metadata must not be mounted into the sandbox.");
      const path = resolve(directory, entry.name);
      const stat = await lstat(path);
      if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile())) throw new Error("Workspace contains a symlink or special file.");
      if (stat.isDirectory()) await walk(path);
      else {
        files++;
        bytes += stat.size;
        if (files > MAX_FILES || bytes > MAX_WORKSPACE_BYTES) throw new Error("Workspace exceeds sandbox file or size limits.");
      }
    }
  }
  await walk(workspace);
  return { workspace, fileCount: files, workspaceBytes: bytes };
}

function dockerArgs({ workspace, image, command, timeoutMs, containerName, jobId }) {
  return [
    "run", "--rm",
    "--name", containerName,
    "--label", "ksi.ksbt.managed=true",
    "--label", "ksi.ksbt.job=" + jobId,
    "--network=none",
    "--read-only",
    "--memory=4g", "--memory-swap=4g",
    "--pull=never",
    "--init",
    "--cpus=2", "--pids-limit=128",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--user=65532:65532",
    "--ulimit=nofile=1024:1024",
    "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=2g",
    "--mount", `type=bind,src=${workspace},dst=/workspace,rw`,
    "--workdir", "/workspace",
    "--env", "HOME=/tmp",
    "--env", "CI=true",
    "--env", "GOPROXY=off",
    "--env", "GOSUMDB=off",
    "--env", "CARGO_NET_OFFLINE=true",
    "--env", "PIP_NO_INDEX=1",
    "--env", "npm_config_offline=true",
    "--stop-timeout", String(Math.max(1, Math.ceil(timeoutMs / 1000))),
    "--entrypoint", "/bin/sh",
    image,
    "-lc",
    'set -eu; mkdir -p /tmp/ksi-cache; if [ -d /opt/ksi-cache ]; then cp -a /opt/ksi-cache/. /tmp/ksi-cache/; fi; export npm_config_cache=/tmp/ksi-cache/npm GRADLE_USER_HOME=/tmp/ksi-cache/gradle GOMODCACHE=/tmp/ksi-cache/go/pkg/mod GOCACHE=/tmp/ksi-cache/go/build CARGO_HOME=/tmp/ksi-cache/cargo; exec "$@"',
    "ks-bt-sandbox",
    command.executable,
    ...command.args,
  ];
}

export async function runSandboxedCommand(input, {
  env = process.env,
  spawnImpl = spawn,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  now = Date.now,
  id = randomUUID,
} = {}) {
  const request = validateSandboxRequest(input, env);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > DEFAULT_TIMEOUT_MS) {
    throw new Error("Sandbox timeout must be between 1 second and 30 minutes.");
  }
  const workspace = await inspectWorkspace(
    request.workspacePath, request.workspaceRoot, request.repository, request.headSha,
  );
  const startedAt = now();
  const jobId = id();
  const steps = [];
  for (const command of request.commands) {
    const started = now();
    const containerName = "ksi-ksbt-" + String(jobId).replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 24) + "-" + steps.length;
    const args = dockerArgs({ workspace: workspace.workspace, image: request.image, command, timeoutMs, containerName, jobId });
    const result = await new Promise((resolveResult, reject) => {
      let stdout = "";
      let stderr = "";
      let timedOut = false;
      let settled = false;
      const child = spawnImpl("docker", args, {
        stdio: ["ignore", "pipe", "pipe"], shell: false, windowsHide: true, cwd: "/",
        env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: "/nonexistent" },
      });
      const finish = (error, code, signal) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error);
        else resolveResult({ code, signal, timedOut, stdout: redactRunnerOutput(stdout), stderr: redactRunnerOutput(stderr) });
      };
      const collect = target => chunk => {
        const value = String(chunk);
        if (target === "stdout") stdout = (stdout + value).slice(-MAX_LOG_BYTES);
        else stderr = (stderr + value).slice(-MAX_LOG_BYTES);
      };
      child.stdout?.on("data", collect("stdout"));
      child.stderr?.on("data", collect("stderr"));
      child.once("error", error => finish(new Error("Docker sandbox could not start: " + error.message)));
      child.once("close", (code, signal) => finish(null, code, signal));
      const timer = setTimeout(() => {
        timedOut = true;
        try {
          const stopChild = spawnImpl("docker", ["stop", "--time", "1", containerName], {
            stdio: "ignore", shell: false, windowsHide: true, cwd: "/",
            env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: "/nonexistent" },
          });
          stopChild.once("error", () => child.kill("SIGKILL"));
          stopChild.once("close", () => child.kill("SIGKILL"));
        } catch {
          child.kill("SIGKILL");
        }
        const forceTimer = setTimeout(() => child.kill("SIGKILL"), 10_000);
        forceTimer.unref?.();
      }, timeoutMs);
      timer.unref?.();
    });
    const step = {
      phase: command.phase,
      executable: command.executable,
      exitCode: result.code,
      signal: result.signal ?? null,
      timedOut: result.timedOut,
      durationMs: Math.max(0, now() - started),
      stdout: result.stdout,
      stderr: result.stderr,
      ...(command.phase === "test"
        ? { testSummary: parseTestSummary({ platform: request.platform, stdout: result.stdout, stderr: result.stderr }) }
        : {}),
    };
    steps.push(step);
    if (result.timedOut || result.code !== 0) {
      return {
        id: jobId,
        repository: request.repository,
        headSha: request.headSha,
        platform: request.platform,
        status: result.timedOut ? "timed_out" : "failed",
        durationMs: Math.max(0, now() - startedAt),
        workspace: { fileCount: workspace.fileCount, workspaceBytes: workspace.workspaceBytes },
        steps,
      };
    }
    if (command.phase === "test" && step.testSummary?.status === "failed") {
      return {
        id: jobId,
        repository: request.repository,
        headSha: request.headSha,
        platform: request.platform,
        status: "failed",
        durationMs: Math.max(0, now() - startedAt),
        workspace: { fileCount: workspace.fileCount, workspaceBytes: workspace.workspaceBytes },
        steps,
      };
    }
  }
  // A zero exit code and console-parsed counts are diagnostic only. The trusted
  // evidence verifier must attest a separately collected report before any pass.
  return {
    id: jobId,
    repository: request.repository,
    headSha: request.headSha,
    platform: request.platform,
    status: "completed_unattested",
    durationMs: Math.max(0, now() - startedAt),
    workspace: { fileCount: workspace.fileCount, workspaceBytes: workspace.workspaceBytes },
    steps,
  };
}

export const SANDBOX_SECURITY_PROFILE = Object.freeze({
  network: "none",
  rootFilesystem: "read-only",
  workspace: "single writable bind mount",
  credentials: "none inherited",
  user: "65532:65532",
  memory: "4 GiB",
  cpu: "2 cores",
  pids: 128,
  capabilities: "all dropped",
  privilegeEscalation: "disabled",
  tmpfs: "2 GiB, noexec, nosuid, nodev",
});
