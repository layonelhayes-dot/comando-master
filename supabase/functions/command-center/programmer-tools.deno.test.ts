import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { createKsiProgrammerTools } from "./programmer-tools.ts";

function githubFile(content: string, sha = "a".repeat(40)): Response {
  return new Response(JSON.stringify({
    type: "file",
    encoding: "base64",
    size: new TextEncoder().encode(content).byteLength,
    sha,
    content: btoa(String.fromCharCode(...new TextEncoder().encode(content))),
  }), { status: 200, headers: { "Content-Type": "application/json" } });
}

Deno.test("Programmer lê arquivo GitHub com limite e preserva SHA", async () => {
  const tools = createKsiProgrammerTools("test-token", {
    fetchImpl: async () => githubFile("export const answer = 42;"),
  });
  const file = await tools.readRepositoryFile("owner/repo", "main", "src/app.ts");
  assertEquals(file.content, "export const answer = 42;");
  assertEquals(file.sha, "a".repeat(40));
  assertEquals(file.truncated, false);
});

Deno.test("Programmer produz proposta vinculada ao SHA sem escrever no GitHub", async () => {
  const tools = createKsiProgrammerTools("test-token", {
    fetchImpl: async () => githubFile("const oldValue = 1;"),
  });
  const proposal = await tools.proposePatch({
    repository: "owner/repo", ref: "main", path: "src/app.ts",
    expectedSha: "a".repeat(40), proposedContent: "const newValue = 2;",
  });
  assertEquals(proposal.status, "awaiting_owner_approval");
  assertEquals(proposal.writePerformed, false);
  assertEquals(proposal.baseSha, "a".repeat(40));
});

Deno.test("Programmer rejeita SHA obsoleto, arquivos secretos e paths perigosos", async () => {
  const tools = createKsiProgrammerTools("test-token", {
    fetchImpl: async () => githubFile("safe content", "b".repeat(40)),
  });
  await assertRejects(() => tools.proposePatch({
    repository: "owner/repo", ref: "main", path: "src/app.ts",
    expectedSha: "a".repeat(40), proposedContent: "safe replacement",
  }));
  await assertRejects(() => tools.readRepositoryFile("owner/repo", "main", ".env"));
  await assertRejects(() => tools.readRepositoryFile("owner/repo", "main", "../../secret.txt"));
  await assertRejects(() => tools.proposePatch({
    repository: "owner/repo", ref: "main", path: "src/app.ts",
    expectedSha: "b".repeat(40), proposedContent: "token=ghp_123456789012345678901234",
  }));
});

Deno.test("Programmer blocks expanded provider and cloud credentials on read and proposal paths", async () => {
  const fineGrainedGithubToken = String.fromCharCode(103, 105, 116, 104, 117, 98, 95, 112, 97, 116, 95) + "123456789012345678901234567890";
  const cloudAccessId = String.fromCharCode(65, 75, 73, 65) + "1234567890ABCDEF";
  const nvidiaToken = String.fromCharCode(110, 118, 97, 112, 105, 45) + "123456789012345678901234567890";
  const tools = createKsiProgrammerTools("test-token", {
    fetchImpl: async () => githubFile("safe content"),
  });
  for (const proposedContent of [fineGrainedGithubToken, cloudAccessId, nvidiaToken]) {
    await assertRejects(() => tools.proposePatch({
      repository: "owner/repo", ref: "main", path: "src/app.ts",
      expectedSha: "a".repeat(40), proposedContent,
    }));
  }
  const unsafeReadTools = createKsiProgrammerTools("test-token", {
    fetchImpl: async () => githubFile(fineGrainedGithubToken),
  });
  await assertRejects(() => unsafeReadTools.readRepositoryFile("owner/repo", "main", "src/app.ts"));
});

Deno.test("Programmer não aceita token vazio", async () => {
  await assertRejects(async () => createKsiProgrammerTools(""));
});

Deno.test("Programmer rejeita nomes de repositório com segmentos especiais", async () => {
  const tools = createKsiProgrammerTools("test-token", {
    fetchImpl: async () => githubFile("safe content"),
  });
  for (const repository of ["../repo", "owner/..", "./repo", "owner/."]) {
    await assertRejects(() => tools.readRepositoryFile(repository, "main", "src/app.ts"));
  }
});

Deno.test("Programmer rejeita JWT e chaves privadas em propostas", async () => {
  const tools = createKsiProgrammerTools("test-token", {
    fetchImpl: async () => githubFile("safe content"),
  });
  for (const proposedContent of [
    "const token = 'eyJabcdefghijk.abcdefghijk.abcdefghijk';",
    "-----BEGIN RSA PRIVATE KEY-----",
  ]) {
    await assertRejects(() => tools.proposePatch({
      repository: "owner/repo", ref: "main", path: "src/app.ts",
      expectedSha: "a".repeat(40), proposedContent,
    }));
  }
});
