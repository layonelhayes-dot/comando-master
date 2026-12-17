import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runSandboxedCommand, validateSandboxRequest, redactRunnerOutput, SANDBOX_SECURITY_PROFILE } from "./runner.mjs";

const sha = "a".repeat(40);
const repository = "owner/project";
const image = "registry.example/ksi/ks-bt-node@sha256:" + "b".repeat(64);
const envFor = root => ({ KS_BT_WORKSPACE_ROOT: root, KS_BT_NODE_IMAGE: image });
const commands = [
  { phase: "install", executable: "npm", args: ["ci", "--offline", "--ignore-scripts", "--no-audit", "--no-fund"] },
  { phase: "test", executable: "npm", args: ["test"] },
  { phase: "build", executable: "npm", args: ["run", "build", "--if-present"] },
];

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "ksi-ksbt-"));
  const workspace = join(root, "11111111-1111-4111-8111-111111111111");
  await mkdir(workspace);
  await writeFile(join(workspace, ".ksi-runner.json"), JSON.stringify({ repository, headSha: sha, ready: true }));
  await writeFile(join(workspace, "package.json"), JSON.stringify({ name: "untrusted-project" }));
  return { root, workspace, cleanup: () => rm(root, { recursive: true, force: true }) };
}

function fakeSpawn({ exitCode = 0, stdout = "ok", stderr = "" } = {}, calls = []) {
  return (binary, args, options) => {
    calls.push({ binary, args, options });
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = signal => { child.killedWith = signal; };
    queueMicrotask(() => {
      child.stdout.end(stdout);
      child.stderr.end(stderr);
      child.emit("close", exitCode, null);
    });
    return child;
  };
}

function validInput(workspacePath) {
  return { repository, headSha: sha, platform: "node", workspacePath, image, commands };
}

test("sandbox security profile disables network, inherited credentials and privilege escalation", () => {
  assert.equal(SANDBOX_SECURITY_PROFILE.network, "none");
  assert.equal(SANDBOX_SECURITY_PROFILE.credentials, "none inherited");
  assert.equal(SANDBOX_SECURITY_PROFILE.privilegeEscalation, "disabled");
});

test("sandbox rejects mutable tags, mismatched commands and invalid revisions", () => {
  const input = validInput("/tmp/workspace");
  assert.throws(() => validateSandboxRequest({ ...input, image: "node:22" }, envFor("/tmp")), /sha256 digest/);
  assert.throws(() => validateSandboxRequest({ ...input, image: "registry.example/attacker@sha256:" + "c".repeat(64) }, envFor("/tmp")), /server-configured/);
  assert.throws(() => validateSandboxRequest({ ...input, headSha: "main" }, envFor("/tmp")), /commit SHA/);
  assert.throws(() => validateSandboxRequest({ ...input, repository: "owner/.." }, envFor("/tmp")), /repository identifier/);
  assert.throws(() => validateSandboxRequest({ ...input, commands: [{ executable: "sh", args: ["-c", "id"] }] }, envFor("/tmp")), /command profile|allowlist/);
  assert.throws(() => validateSandboxRequest({ ...input, commands: commands.map((command, index) => index === 1 ? { ...command, phase: "build" } : command) }, envFor("/tmp")), /command profile|allowlist/);
});

test("sandbox runs only the allowlisted profile inside a no-network, resource-limited container", async () => {
  const f = await fixture();
  try {
    const calls = [];
    const result = await runSandboxedCommand(validInput(f.workspace), {
      env: envFor(f.root), spawnImpl: fakeSpawn({}, calls), id: () => "job-1",
    });
    assert.equal(result.status, "completed_unattested");
    assert.equal(result.steps.length, 3);
    assert.equal(calls.length, 3);
    const args = calls[0].args;
    assert.ok(args.includes("--network=none"));
    assert.ok(args.includes("--read-only"));
    assert.ok(args.includes("--cap-drop=ALL"));
    assert.ok(args.includes("--security-opt=no-new-privileges"));
    assert.ok(args.includes("--pids-limit=128"));
    assert.ok(args.includes("--memory=4g"));
    assert.ok(args.includes("--cpus=2"));
    assert.ok(args.includes("--user=65532:65532"));
    assert.ok(args.includes("--pull=never"));
    assert.ok(args.includes("--init"));
    assert.ok(args.includes("--label"));
    assert.ok(!args.some(arg => arg.includes("SERVICE_ROLE") || arg.includes("WORKER_SECRET")));
    assert.deepEqual(Object.keys(calls[0].options.env).sort(), ["HOME", "PATH"]);
    assert.equal(calls[0].options.shell, false);
  } finally { await f.cleanup(); }
});

test("runner output redaction removes complete PEM blocks and common provider credentials", () => {
  const privateKey = "-----BEGIN PRIVATE KEY-----\nMIIEvSyntheticPrivateMaterial\n-----END PRIVATE KEY-----";
  const values = [
    "github_pat_" + "A".repeat(30),
    "npm_" + "B".repeat(36),
    "pypi-" + "C".repeat(40),
    "sk_live_" + "D".repeat(24),
    "SG." + "E".repeat(20) + "." + "F".repeat(24),
    "AKIA" + "G".repeat(16),
    "eyJ" + "H".repeat(20) + "." + "I".repeat(20) + "." + "J".repeat(20),
  ];
  const output = redactRunnerOutput([privateKey, ...values].join("\n"));
  assert.ok(!output.includes("MIIEvSyntheticPrivateMaterial"));
  for (const value of values) assert.ok(!output.includes(value));
  assert.ok(output.includes("[REDACTED]"));
});

test("sandbox stops at first failing command and redacts captured output", async () => {
  const f = await fixture();
  try {
    const calls = [];
    const result = await runSandboxedCommand(validInput(f.workspace), {
      env: envFor(f.root),
      spawnImpl: fakeSpawn({ exitCode: 1, stderr: "token=secret-value" }, calls),
      id: () => "job-failed",
    });
    assert.equal(result.status, "failed");
    assert.equal(calls.length, 1);
    assert.ok(!JSON.stringify(result).includes("secret-value"));
    assert.ok(JSON.stringify(result).includes("[REDACTED]"));
  } finally { await f.cleanup(); }
});

test("sandbox refuses a workspace with mismatched provenance or symlinks", async () => {
  const f = await fixture();
  try {
    await writeFile(join(f.workspace, ".ksi-runner.json"), JSON.stringify({ repository, headSha: "c".repeat(40), ready: true }));
    await assert.rejects(runSandboxedCommand(validInput(f.workspace), { env: envFor(f.root), spawnImpl: fakeSpawn() }), /does not match/);
    await writeFile(join(f.workspace, ".ksi-runner.json"), JSON.stringify({ repository, headSha: sha, ready: true }));
    await symlink(join(f.root, "outside"), join(f.workspace, "link"));
    await assert.rejects(runSandboxedCommand(validInput(f.workspace), { env: envFor(f.root), spawnImpl: fakeSpawn() }), /symlink or special file/);
  } finally { await f.cleanup(); }
});

test("sandbox rejects Git metadata and workspaces outside its private root", async () => {
  const f = await fixture();
  try {
    await mkdir(join(f.workspace, ".git"));
    await assert.rejects(runSandboxedCommand(validInput(f.workspace), { env: envFor(f.root), spawnImpl: fakeSpawn() }), /Git metadata/);
    await assert.rejects(runSandboxedCommand(validInput(tmpdir()), { env: envFor(f.root), spawnImpl: fakeSpawn() }));
  } finally { await f.cleanup(); }
});

test("sandbox attaches parsed test counts only when a recognized report is present", async () => {
  const f = await fixture();
  try {
    const parsed = await runSandboxedCommand(validInput(f.workspace), {
      env: envFor(f.root), spawnImpl: fakeSpawn({ stdout: "Tests  2 passed (2)" }), id: () => "job-report",
    });
    assert.equal(parsed.status, "completed_unattested");
    assert.deepEqual(parsed.steps[1].testSummary, {
      source: "vitest-summary", total: 2, passed: 2, failed: 0, skipped: 0, status: "passed", attested: false,
    });

    const unknown = await runSandboxedCommand(validInput(f.workspace), {
      env: envFor(f.root), spawnImpl: fakeSpawn({ stdout: "BUILD SUCCESSFUL" }), id: () => "job-no-report",
    });
    assert.equal(unknown.steps[1].testSummary, null);
    assert.equal(unknown.status, "completed_unattested");
  } finally { await f.cleanup(); }
});

test("runner never labels console-only or missing test summaries as passed", async () => {
  const f = await fixture();
  try {
    const result = await runSandboxedCommand(validInput(f.workspace), {
      env: envFor(f.root),
      spawnImpl: fakeSpawn({ stdout: "BUILD SUCCESSFUL" }),
      id: () => "job-unattested",
    });
    assert.notEqual(result.status, "passed");
    assert.equal(result.status, "completed_unattested");
    assert.equal(result.steps[1].testSummary, null);
  } finally { await f.cleanup(); }
});

test("runner reports a diagnostic test failure even if the process exits zero", async () => {
  const f = await fixture();
  try {
    const result = await runSandboxedCommand(validInput(f.workspace), {
      env: envFor(f.root),
      spawnImpl: fakeSpawn({ stdout: "Tests 1 failed (1)" }),
      id: () => "job-diagnostic-failure",
    });
    assert.equal(result.status, "failed");
    assert.equal(result.steps[1].testSummary?.failed, 1);
    assert.equal(result.steps[1].testSummary?.attested, false);
  } finally { await f.cleanup(); }
});
