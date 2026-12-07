import { describe, expect, it } from "vitest";
import { buildBrowserlessFunction, isDisallowedBrowserHost, validateBrowserTask } from "../../supabase/functions/command-center/browser-automation";

describe("STINGER browser automation policy", () => {
  it("accepts bounded HTTPS navigation and supported form actions", () => {
    const task = validateBrowserTask({
      url: "https://example.com/login",
      steps: [
        { action: "fill", selector: "#email", value: "user@example.com" },
        { action: "click", selector: "button[type=submit]" },
        { action: "read" },
        { action: "screenshot" },
      ],
    });
    expect(task.steps).toHaveLength(4);
    expect(buildBrowserlessFunction(task)).toContain("page.$");
    expect(buildBrowserlessFunction(task)).not.toContain("eval(");
  });

  it.each([
    "http://example.com",
    "https://localhost",
    "https://127.0.0.1",
    "https://192.168.1.1",
    "https://10.0.0.1",
    "https://169.254.1.1",
    "https://metadata.google.internal",
    "https://service.local.",
    "https://host.test",
    "https://printer.home.arpa",
    "https://user:pass@example.com",
  ])("rejects unsafe browser target %s", (url) => {
    expect(() => validateBrowserTask({ url, steps: [] })).toThrow();
  });

  it("blocks reserved and single-label hostnames including trailing-dot variants", () => {
    expect(isDisallowedBrowserHost("metadata.google.internal")).toBe(true);
    expect(isDisallowedBrowserHost("printer.local.")).toBe(true);
    expect(isDisallowedBrowserHost("host.test")).toBe(true);
    expect(isDisallowedBrowserHost("public.example.com")).toBe(false);
  });

  it("rejects arbitrary scripts, unsupported actions and excessive steps", () => {
    expect(() => validateBrowserTask({ url: "https://example.com", steps: [{ action: "evaluate", script: "fetch(...)" }] })).toThrow();
    expect(() => validateBrowserTask({ url: "https://example.com", steps: Array.from({ length: 21 }, () => ({ action: "read" })) })).toThrow();
    expect(() => validateBrowserTask({ url: "https://example.com", steps: [{ action: "wait", milliseconds: 6000 }] })).toThrow();
  });

  it("accepts bounded upload and same-origin download steps", () => {
    const task = validateBrowserTask({
      url: "https://example.com",
      steps: [
        { action: "upload", selector: "input[type=file]", filename: "report.pdf", mimeType: "application/pdf", base64: "dGVzdA==" },
        { action: "download", selector: "a.download" },
      ],
    });
    const code = buildBrowserlessFunction(task);
    expect(code).toContain("element.uploadFile");
    expect(code).toContain("node:fs/promises");
    expect(code).toContain("same-origin");
    expect(code).toContain("credentials: \"same-origin\"");
  });

  it("rejects unsafe upload filenames and oversized upload payloads", () => {
    expect(() => validateBrowserTask({ url:"https://example.com", steps:[{ action:"upload", selector:"input", filename:"../secret.txt", mimeType:"text/plain", base64:"dGVzdA==" }] })).toThrow();
    expect(() => validateBrowserTask({ url:"https://example.com", steps:[{ action:"upload", selector:"input", filename:"safe.txt", mimeType:"text/plain", base64:"!" }] })).toThrow();
  });

  it("does not include Browserless credentials in generated browser code", () => {
    const code = buildBrowserlessFunction(validateBrowserTask({ url: "https://example.com", steps: [{ action: "read" }] }));
    expect(code).not.toContain("token=");
    expect(code).not.toContain("BROWSERLESS_API_KEY");
  });
});
