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

  it("uses the documented DeepSeek V4 Pro model through Chat Completions", async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({
      choices: [{ message: { content: "Resposta DeepSeek" } }],
    }), { status: 200 }));

    const answer = await runExternalStingerProvider("deepseek", "deepseek-test-key", "Teste");

    expect(answer).toBe("Resposta DeepSeek");
    expect(String(mockFetch.mock.calls[0][0])).toBe("https://api.deepseek.com/chat/completions");
    const body = JSON.parse(String(mockFetch.mock.calls[0][1]?.body));
    expect(body.model).toBe("deepseek-v4-pro");
  });

  it("discovers an available Grok model before sending a completion request", async () => {
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: "grok-4.7" }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { content: "Resposta Grok" } }],
      }), { status: 200 }));

    const answer = await runExternalStingerProvider("xai", "xai-test-key", "Teste");

    expect(answer).toBe("Resposta Grok");
    expect(String(mockFetch.mock.calls[0][0])).toBe("https://api.x.ai/v1/models");
    expect(String(mockFetch.mock.calls[1][0])).toBe("https://api.x.ai/v1/chat/completions");
    const body = JSON.parse(String(mockFetch.mock.calls[1][1]?.body));
    expect(body.model).toBe("grok-4.7");
  });
});
