import { describe, expect, it } from "vitest";
import { parseJsonRequest, RequestValidationError } from "../../supabase/functions/command-center/http-guards";

function request(body: string, contentType = "application/json") {
  return new Request("https://ksi.local/functions/v1/command-center", {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });
}

describe("STINGER bounded JSON request parser", () => {
  it("accepts a valid JSON object", async () => {
    await expect(parseJsonRequest(request('{"action":"analyze"}'))).resolves.toEqual({ action: "analyze" });
  });

  it("rejects malformed JSON with HTTP 400", async () => {
    await expect(parseJsonRequest(request("{"))).rejects.toMatchObject({
      name: "RequestValidationError",
      status: 400,
    });
  });

  it("rejects arrays and primitive JSON values", async () => {
    await expect(parseJsonRequest(request("[]"))).rejects.toBeInstanceOf(RequestValidationError);
    await expect(parseJsonRequest(request('"text"'))).rejects.toBeInstanceOf(RequestValidationError);
  });

  it("rejects non-JSON content types with HTTP 415", async () => {
    await expect(parseJsonRequest(request("{}", "text/plain"))).rejects.toMatchObject({ status: 415 });
  });

  it("enforces the actual streamed body size even without Content-Length", async () => {
    await expect(parseJsonRequest(request('{"payload":"123456789"}'), 12)).rejects.toMatchObject({ status: 413 });
  });

  it("rejects a declared oversized body before reading it", async () => {
    const oversized = new Request("https://ksi.local/functions/v1/command-center", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "1000" },
      body: "{}",
    });
    await expect(parseJsonRequest(oversized, 10)).rejects.toMatchObject({ status: 413 });
  });
});
