import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runExternalStingerProvider } from "../../supabase/functions/command-center/ai-providers";

describe("STINGER external AI provider adapters", () => {
  const mockFetch = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends a valid Anthropic Messages request and extracts text blocks", async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({
      content: [{ type: "text", text: "Resposta Claude" }],
    }), { status: 200 }));

    const answer = await runExternalStingerProvider("anthropic", "anthropic-test-key", "Teste", "contexto", "owner/repo");

    expect(answer).toBe("Resposta Claude");
    expect(String(mockFetch.mock.calls[0][0])).toBe("https://api.anthropic.com/v1/messages");
    expect(mockFetch.mock.calls[0][1]?.headers).toMatchObject({
      "x-api-key": "anthropic-test-key",
      "anthropic-version": "2023-06-01",
    });
    const body = JSON.parse(String(mockFetch.mock.calls[0][1]?.body));
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.system).toContain("owner/repo");
  });

  it("uses the documented DeepSeek V4 Pro Responses API and hides reasoning items", async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({
      status: "completed",
      output: [
        { type: "reasoning", content: [{ type: "reasoning_text", text: "private reasoning must not leak" }] },
        { type: "message", content: [{ type: "output_text", text: "Resposta DeepSeek" }] },
      ],
    }), { status: 200 }));

    const answer = await runExternalStingerProvider("deepseek", "deepseek-test-key", "Teste");

    expect(answer).toBe("Resposta DeepSeek");
    expect(String(mockFetch.mock.calls[0][0])).toBe("https://api.deepseek.com/responses");
    const body = JSON.parse(String(mockFetch.mock.calls[0][1]?.body));
    expect(body.model).toBe("deepseek-v4-pro");
    expect(body.reasoning.effort).toBe("high");
    expect(body.safety_check.level).toBe("high");
    expect(body.store).toBe(false);
    expect(body.instructions).toContain("comando-master");
  });

  it("uses Grok 4.7 Responses API with high reasoning effort", async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({
      status: "completed",
      output: [
        { type: "reasoning", encrypted_content: "opaque-ciphertext" },
        { type: "message", content: [{ type: "output_text", text: "Resposta Grok" }] },
      ],
    }), { status: 200 }));

    const answer = await runExternalStingerProvider("xai", "xai-test-key", "Teste");

    expect(answer).toBe("Resposta Grok");
    expect(String(mockFetch.mock.calls[0][0])).toBe("https://api.x.ai/v1/responses");
    const body = JSON.parse(String(mockFetch.mock.calls[0][1]?.body));
    expect(body.model).toBe("grok-4.7");
    expect(body.reasoning.effort).toBe("high");
    expect(body.store).toBe(false);
  });

  it("does not expose provider error bodies that could echo request data or credentials", async () => {
    mockFetch.mockResolvedValueOnce(new Response("invalid key secret-value-must-not-leak", {
      status: 401,
      headers: { "request-id": "req-test-123" },
    }));
    let error: unknown;
    try {
      await runExternalStingerProvider("deepseek", "deepseek-test-key", "Teste");
    } catch (caught) {
      error = caught;
    }
    expect(String(error)).toContain("DEEPSEEK (401)");
    expect(String(error)).toContain("req-test-123");
    expect(String(error)).not.toContain("secret-value-must-not-leak");
  });
});
