import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readFile, chmod, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareSandboxWorkspace, cleanupSandboxWorkspace } from "./workspace.mjs";

async function gitFixture(files = { "package.json": "{\"name\":\"fixture\"}", "src/index.js": "export const ok = true;" }) {
  const root = await mkdtemp(join(tmpdir(), "ksi-ksbt-source-"));
  const source = join(root, "source");
  const workspaceRoot = join(root, "workspaces");
  await mkdir(source);
  await mkdir(workspaceRoot, { mode: 0o700 });
  await chmod(workspaceRoot, 0o700);
  execFileSync("git", ["init", source], { stdio: "ignore" });
  execFileSync("git", ["-C", source, "config", "user.email", "ks-bt-test@example.invalid"]);
  execFileSync("git", ["-C", source, "config", "user.name", "KS-BT Test"]);
  execFileSync("git", ["-C", source, "remote", "add", "origin", "https://github.com/owner/project.git"]);
  for (const [path, value] of Object.entries(files)) {
    const target = join(source, path);
    await mkdir(join(target, ".."), { recursive: true });
    await writeFile(target, value);
  }
  execFileSync("git", ["-C", source, "add", "-A"]);
  execFileSync("git", ["-C", source, "commit", "-m", "fixture"], { stdio: "ignore" });
  const headSha = execFileSync("git", ["-C", source, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  return { root, source, workspaceRoot, headSha, cleanup: () => rm(root, { recursive: true, force: true }) };
}

test("staging copies only tracked files from the exact clean repository commit", async () => {
  const f = await gitFixture();
  try {
    await writeFile(join(f.source, ".untracked-secret"), "not tracked and must never be copied");
    const staged = await prepareSandboxWorkspace({
      sourcePath: f.source, workspaceRoot: f.workspaceRoot,
      repository: "owner/project", headSha: f.headSha,
      jobId: "11111111-1111-4111-8111-111111111111",
    });
    assert.equal(staged.fileCount, 2);
    assert.equal(await readFile(join(staged.workspacePath, "src/index.js"), "utf8"), "export const ok = true;");
    await assert.rejects(readFile(join(staged.workspacePath, ".untracked-secret")));
    const marker = JSON.parse(await readFile(join(staged.workspacePath, ".ksi-runner.json"), "utf8"));
    assert.equal(marker.headSha, f.headSha);
    assert.equal(await cleanupSandboxWorkspace({ workspacePath: staged.workspacePath, workspaceRoot: f.workspaceRoot }), true);
  } finally { await f.cleanup(); }
});

test("staging refuses a mismatched SHA, wrong origin and modified tracked files", async () => {
  const f = await gitFixture();
  try {
    await assert.rejects(prepareSandboxWorkspace({
      sourcePath: f.source, workspaceRoot: f.workspaceRoot, repository: "owner/project",
      headSha: "f".repeat(40),
    }), /does not match/);
    await writeFile(join(f.source, "package.json"), "modified");
    await assert.rejects(prepareSandboxWorkspace({
      sourcePath: f.source, workspaceRoot: f.workspaceRoot, repository: "owner/project",
      headSha: f.headSha,
    }), /modified tracked files/);
  } finally { await f.cleanup(); }
});

test("staging refuses credential files and submodule or symlink entries", async () => {
  const f = await gitFixture({ ".env.production": "SECRET=never-copy" });
  try {
    await assert.rejects(prepareSandboxWorkspace({
      sourcePath: f.source, workspaceRoot: f.workspaceRoot, repository: "owner/project",
      headSha: f.headSha,
    }), /credential or private-key file/);
  } finally { await f.cleanup(); }
});

test("staging refuses cloud credential stores, private-key filenames and credential JSON", async () => {
  const sensitivePaths = [
    ".config/gcloud/application_default_credentials.json",
    ".docker/config.json",
    ".kube/config",
    "keys/id_rsa",
    "certs/client.p12",
    "infra/terraform.tfstate",
  ];
  for (const path of sensitivePaths) {
    const f = await gitFixture({ [path]: "synthetic credential material" });
    try {
      await assert.rejects(prepareSandboxWorkspace({
        sourcePath: f.source, workspaceRoot: f.workspaceRoot,
        repository: "owner/project", headSha: f.headSha,
      }));
    } finally { await f.cleanup(); }
  }

  const f = await gitFixture({
    "src/provider.json": JSON.stringify({ client_secret: "synthetic-secret-value-123" }),
  });
  try {
    await assert.rejects(prepareSandboxWorkspace({
      sourcePath: f.source, workspaceRoot: f.workspaceRoot,
      repository: "owner/project", headSha: f.headSha,
    }), /secret-shaped material/);
  } finally { await f.cleanup(); }
});

test("cleanup refuses paths outside the private workspace root", async () => {
  const f = await gitFixture();
  try {
    await assert.rejects(cleanupSandboxWorkspace({ workspacePath: f.source, workspaceRoot: f.workspaceRoot }));
  } finally { await f.cleanup(); }
});

test("staging refuses secret-shaped content in otherwise ordinary tracked source", async () => {
  const f = await gitFixture({ "src/config.js": 'export const token = "github_pat_abcdefghijklmnopqrstuvwxyz1234567890";' });
  try {
    await assert.rejects(prepareSandboxWorkspace({
      sourcePath: f.source, workspaceRoot: f.workspaceRoot, repository: "owner/project",
      headSha: f.headSha,
    }), /secret-shaped material/);
  } finally { await f.cleanup(); }
});

test("staging refuses tracked symlinks and a non-GitHub origin", async () => {
  const f = await gitFixture();
  try {
    execFileSync("git", ["-C", f.source, "remote", "set-url", "origin", "https://example.invalid/owner/project.git"]);
    await assert.rejects(prepareSandboxWorkspace({
      sourcePath: f.source, workspaceRoot: f.workspaceRoot, repository: "owner/project",
      headSha: f.headSha,
    }), /origin does not match/);
    execFileSync("git", ["-C", f.source, "remote", "set-url", "origin", "https://github.com/owner/project.git"]);
    await writeFile(join(f.source, "outside-target"), "not copied");
    execFileSync("ln", ["-s", "outside-target", join(f.source, "linked-file")]);
    execFileSync("git", ["-C", f.source, "add", "linked-file"]);
    execFileSync("git", ["-C", f.source, "commit", "-m", "add symlink"], { stdio: "ignore" });
    const symlinkSha = execFileSync("git", ["-C", f.source, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    await assert.rejects(prepareSandboxWorkspace({
      sourcePath: f.source, workspaceRoot: f.workspaceRoot, repository: "owner/project",
      headSha: symlinkSha,
    }), /Submodules, symlinks/);
  } finally { await f.cleanup(); }
});
