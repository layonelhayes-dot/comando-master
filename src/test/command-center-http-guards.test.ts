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

  it("redacts NVIDIA Nemotron API keys in diagnostic logs", async () => {
    const { redactLogSecrets } = await import("../../supabase/functions/command-center/http-guards");
    const token = "nvapi-" + "n".repeat(40);
    const safe = redactLogSecrets("NVIDIA_NEMOTRON_API_KEY=" + token);
    expect(safe).not.toContain(token);
    expect(safe).toContain("[REDACTED_NVIDIA_API_KEY]");
  });
});

describe("STINGER log secret redaction", () => {
  it("redacts provider keys and bearer tokens before diagnostics are shared", async () => {
    const { redactLogSecrets } = await import("../../supabase/functions/command-center/http-guards");
    const line = "sk-abcdefghijklmnopqrstuvwxyz123456 Bearer abcdefghijklmnopqrstuvwxyz123456";
    const safe = redactLogSecrets(line);
    expect(safe).not.toContain("sk-abcdefghijklmnopqrstuvwxyz123456");
    expect(safe).not.toContain("abcdefghijklmnopqrstuvwxyz123456");
    expect(safe).toContain("[REDACTED_OPENAI_KEY]");
    expect(safe).toContain("Bearer [REDACTED]");
  });

  it("redacts fine-grained GitHub personal access tokens", async () => {
    const { redactLogSecrets } = await import("../../supabase/functions/command-center/http-guards");
    const token = "github_pat_" + "a".repeat(82);
    const safe = redactLogSecrets("authorization=" + token);
    expect(safe).not.toContain(token);
    expect(safe).toContain("[REDACTED_GITHUB_TOKEN]");
  });

  it("redacts Tavily, Vercel and Render provider tokens", async () => {
    const { redactLogSecrets } = await import("../../supabase/functions/command-center/http-guards");
    const safe = redactLogSecrets("tvly-" + "t".repeat(24) + " vercel_" + "v".repeat(24) + " rnd_" + "r".repeat(24));
    expect(safe).not.toMatch(/tvly-|vercel_|rnd_/);
    expect(safe).toContain("[REDACTED_TAVILY_KEY]");
    expect(safe).toContain("[REDACTED_VERCEL_TOKEN]");
    expect(safe).toContain("[REDACTED_RENDER_TOKEN]");
  });

  it("redacts environment-style provider secrets in diagnostic logs", async () => {
    const { redactLogSecrets } = await import("../../supabase/functions/command-center/http-guards");
    const safe = redactLogSecrets('"KSI_INTEGRATION_ENCRYPTION_KEY": "' + "a".repeat(40) + '" OPENAI_API_KEY=' + "b".repeat(32));
    expect(safe).not.toContain("a".repeat(40));
    expect(safe).not.toContain("b".repeat(32));
    expect(safe).toContain("[REDACTED_PROVIDER_SECRET]");
  });

  it("redacts Google, Resend and Supabase tokens", async () => {
    const { redactLogSecrets } = await import("../../supabase/functions/command-center/http-guards");
    const safe = redactLogSecrets("AIza123456789012345678901234567890123 re_123456789012345678901234 sb_secret_12345678901234567890");
    expect(safe).not.toMatch(/AIza|re_123|sb_secret_/);
  });
});
