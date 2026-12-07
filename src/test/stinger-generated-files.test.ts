import { describe, expect, it } from "vitest";
import { validateStingerGeneratedFile, validateStingerGeneratedFiles, validateStingerTestPreservation } from "../../supabase/functions/command-center/generated-files";

const policy = {
  existingPaths: ["src/test/example.test.ts", "src/private.ts", "supabase/functions/command-center/index.ts"],
  suppliedPaths: ["src/test/example.test.ts", "supabase/functions/command-center/index.ts"],
  allowedExistingRoots: ["src/", "supabase/functions/"],
  allowNewSourceFiles: true,
};

describe("STINGER generated file safety", () => {
  it("allows selected existing source and test files", () => {
    expect(validateStingerGeneratedFile({ path: "src/test/example.test.ts", content: "export const value = 1;" }, policy).path).toBe("src/test/example.test.ts");
    expect(validateStingerGeneratedFile({ path: "supabase/functions/command-center/index.ts", content: "export const value = 1;" }, policy).path).toContain("command-center/index.ts");
  });

  it("allows new files only under src", () => {
    expect(validateStingerGeneratedFile({ path: "src/lib/new-module.ts", content: "export {};" }, policy).path).toBe("src/lib/new-module.ts");
    expect(() => validateStingerGeneratedFile({ path: "supabase/functions/new.ts", content: "export {};" }, policy)).toThrow("não permitido");
  });

  it("allows controlled edits in project modules but blocks Lovable-managed schema", () => {
    const extendedPolicy = {
      existingPaths: ["workers/stinger-worker/src/index.mjs", "ks-c/scripts/build.py", ".github/workflows/ksi.yml"],
      suppliedPaths: ["workers/stinger-worker/src/index.mjs", "ks-c/scripts/build.py", ".github/workflows/ksi.yml"],
      allowedExistingRoots: ["workers/", "ks-c/", ".github/workflows/"],
      allowedNewRoots: ["workers/", "ks-c/", "android-wrapper/", "docs/"],
      allowNewSourceFiles: true,
    };
    expect(validateStingerGeneratedFile({ path: "workers/stinger-worker/src/index.mjs", content: "export {};" }, extendedPolicy).path).toContain("workers/");
    expect(validateStingerGeneratedFile({ path: "ks-c/scripts/build.py", content: "print('ok')" }, extendedPolicy).path).toContain("ks-c/");
    expect(() => validateStingerGeneratedFile({ path: "supabase/migrations/202612060005_add_example.sql", content: "select 1;" }, extendedPolicy)).toThrow("não permitido");
    expect(() => validateStingerGeneratedFile({ path: "drizzle/0001_add_example.sql", content: "select 1;" }, extendedPolicy)).toThrow("não permitido");
    expect(() => validateStingerGeneratedFile({ path: "supabase/migrations/new.sql", content: "select 1;" }, extendedPolicy)).toThrow("não permitido");
    expect(() => validateStingerGeneratedFile({ path: ".github/workflows/new.yml", content: "name: unsafe" }, extendedPolicy)).toThrow("não permitido");
  });

  it("rejects existing files that were not supplied to the model", () => {
    expect(() => validateStingerGeneratedFile({ path: "src/private.ts", content: "export {};" }, policy)).toThrow("não permitido");
  });

  it("rejects traversal, hidden environment files and unsupported extensions", () => {
    expect(() => validateStingerGeneratedFile({ path: "src/../.env", content: "x" }, policy)).toThrow("não permitido");
    expect(() => validateStingerGeneratedFile({ path: "src/.env.local", content: "x" }, policy)).toThrow("não permitido");
    expect(() => validateStingerGeneratedFile({ path: "src/image.png", content: "x" }, policy)).toThrow("não permitido");
  });

  it("rejects empty, oversized and null-byte content", () => {
    expect(() => validateStingerGeneratedFile({ path: "src/a.ts", content: " " }, policy)).toThrow("não permitido");
    expect(() => validateStingerGeneratedFile({ path: "src/a.ts", content: "x".repeat(100_001) }, policy)).toThrow("não permitido");
    expect(() => validateStingerGeneratedFile({ path: "src/a.ts", content: "x\0y" }, policy)).toThrow("não permitido");
  });

  it("rejects duplicate paths in one generated change set", () => {
    expect(() => validateStingerGeneratedFiles([
      { path: "src/new.ts", content: "export {};" },
      { path: "src/new.ts", content: "export const x = 1;" },
    ], policy)).toThrow("duplicado");
  });

  it("enforces aggregate file-count and byte limits", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ path: "src/file-" + i + ".ts", content: "x" }));
    expect(() => validateStingerGeneratedFiles(many, policy, { maxFiles: 8 })).toThrow("Limite de 8 arquivos");
    const large = Array.from({ length: 4 }, (_, i) => ({ path: "src/large-" + i + ".ts", content: "x".repeat(80000) }));
    expect(() => validateStingerGeneratedFiles(large, policy, { maxFiles: 8, maxBytes: 300000 })).toThrow("Limite total");
  });

  it("prevents a repair from removing existing test cases or assertions", () => {
    const original = 'it("keeps auth protected", () => { expect(true).toBe(true); });';
    expect(() => validateStingerTestPreservation("src/test/auth.test.ts", original, 'it("keeps auth protected", () => {});')).toThrow("reduzir as asserções");
    expect(() => validateStingerTestPreservation("src/test/auth.test.ts", original, 'it("different test", () => { expect(true).toBe(true); });')).toThrow("remover ou renomear");
    expect(() => validateStingerTestPreservation("src/test/auth.test.ts", original, 'it.skip("keeps auth protected", () => { expect(true).toBe(true); });')).toThrow("marcar testes como ignorados");
    expect(() => validateStingerTestPreservation("src/test/auth.test.ts", original, original + '\nit("new case", () => { expect(1).toBe(1); });')).not.toThrow();
  });

  it("preserves Python KS-C test functions", () => {
    const original = 'def test_create_app():\n    assert True\ndef test_rejects_invalid_spec():\n    assert False';
    expect(() => validateStingerTestPreservation("ks-c/tests/test_app.py", original, 'def test_create_app():\n    assert True')).toThrow("remover ou renomear");
  });

  it("rejects provider tokens and private keys in generated content", () => {
    for (const secret of [
      "sk-proj-abcdefghijklmnopqrstuvwxyz123456",
      "AIza1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      "github_pat_" + "a".repeat(40),
      "tvly-" + "a".repeat(30),
      "vercel_" + "a".repeat(30),
      "rnd_" + "a".repeat(30),
      "re_" + "a".repeat(30),
      "sb_secret_" + "a".repeat(24),
      "OPENAI_API_KEY=" + "a".repeat(32),
      '"KSI_INTEGRATION_ENCRYPTION_KEY": "' + "a".repeat(40) + '"',
      "Authorization: Bearer " + "a".repeat(32),
      "AKIA" + "A".repeat(16),
      "-----BEGIN PRIVATE KEY-----",
    ]) {
      expect(() => validateStingerGeneratedFile({ path: "src/a.ts", content: "const token = \"" + secret + "\";" }, policy)).toThrow("credencial");
    }
  });
});