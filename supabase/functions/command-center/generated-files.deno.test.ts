import assert from "node:assert/strict";
import { validateStingerGeneratedFiles } from "./generated-files.ts";

Deno.test("STINGER may create a new TypeScript module directly in command-center", () => {
  const files = validateStingerGeneratedFiles(
    [{ path: "supabase/functions/command-center/new-helper.ts", content: "export const answer = 42;" }],
    { existingPaths: [], suppliedPaths: [], allowNewSourceFiles: true },
  );
  assert.equal(files.length, 1);
  assert.equal(files[0].path, "supabase/functions/command-center/new-helper.ts");
});

Deno.test("STINGER may still create new application source files", () => {
  const files = validateStingerGeneratedFiles(
    [{ path: "src/lib/new-helper.ts", content: "export const answer = 42;" }],
    { existingPaths: [], suppliedPaths: [], allowNewSourceFiles: true },
  );
  assert.equal(files.length, 1);
});

Deno.test("STINGER cannot create backend modules in other functions or nested folders", async () => {
  for (const path of [
    "supabase/functions/other-function/new-helper.ts",
    "supabase/functions/command-center/internal/new-helper.ts",
  ]) {
    await assert.rejects(async () => validateStingerGeneratedFiles(
      [{ path, content: "export const answer = 42;" }],
      { existingPaths: [], suppliedPaths: [], allowNewSourceFiles: true },
    ), /Arquivo gerado não permitido/);
  }
});

Deno.test("STINGER still cannot create package manifests or dependency files", async () => {
  await assert.rejects(async () => validateStingerGeneratedFiles(
    [{ path: "src/package.json", content: '{"scripts":{"test":"echo unsafe"}}' }],
    { existingPaths: [], suppliedPaths: [], allowNewSourceFiles: true },
  ), /Arquivo gerado não permitido/);
});
