import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { validateStingerGeneratedFiles } from "./generated-files.ts";

Deno.test("STINGER may create a new TypeScript module directly in command-center", () => {
  const files = validateStingerGeneratedFiles(
    [{ path: "supabase/functions/command-center/new-helper.ts", content: "export const answer = 42;" }],
    { existingPaths: [], suppliedPaths: [], allowNewSourceFiles: true },
  );
  assertEquals(files.length, 1);
  assertEquals(files[0].path, "supabase/functions/command-center/new-helper.ts");
});

Deno.test("STINGER may still create new application source files", () => {
  const files = validateStingerGeneratedFiles(
    [{ path: "src/lib/new-helper.ts", content: "export const answer = 42;" }],
    { existingPaths: [], suppliedPaths: [], allowNewSourceFiles: true },
  );
  assertEquals(files.length, 1);
});

Deno.test("STINGER cannot create backend modules in other functions or nested folders", async () => {
  for (const path of [
    "supabase/functions/other-function/new-helper.ts",
    "supabase/functions/command-center/internal/new-helper.ts",
  ]) {
    await assertRejects(
      async () => validateStingerGeneratedFiles(
        [{ path, content: "export const answer = 42;" }],
        { existingPaths: [], suppliedPaths: [], allowNewSourceFiles: true },
      ),
      Error,
      "Arquivo gerado não permitido",
    );
  }
});

Deno.test("STINGER still cannot create package manifests or dependency files", async () => {
  await assertRejects(
    async () => validateStingerGeneratedFiles(
      [{ path: "src/package.json", content: '{"scripts":{"test":"echo unsafe"}}' }],
      { existingPaths: [], suppliedPaths: [], allowNewSourceFiles: true },
    ),
    Error,
    "Arquivo gerado não permitido",
  );
});
