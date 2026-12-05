import { describe, expect, it } from "vitest";
import { parseStingerModelJson } from "../../supabase/functions/command-center/model-output";

describe("STINGER structured model output", () => {
  it("parses a plain JSON object", () => {
    expect(parseStingerModelJson<{ paths: string[] }>('{"paths":["src/app.ts"]}')).toEqual({ paths: ["src/app.ts"] });
  });

  it("accepts a JSON code fence returned by a model", () => {
    expect(parseStingerModelJson<{ summary: string }>("```json\n{\"summary\":\"feito\"}\n```")).toEqual({ summary: "feito" });
  });

  it("rejects empty and malformed output with a controlled error", () => {
    expect(() => parseStingerModelJson("")).toThrow("resposta vazia");
    expect(() => parseStingerModelJson("{")).toThrow("JSON inválido");
  });

  it("rejects arrays and primitive JSON values", () => {
    expect(() => parseStingerModelJson("[]")).toThrow("objeto JSON");
    expect(() => parseStingerModelJson("null")).toThrow("objeto JSON");
    expect(() => parseStingerModelJson("\"texto\"")).toThrow("objeto JSON");
  });
});