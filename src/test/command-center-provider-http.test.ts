import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchModelWithTimeout, fetchWithTimeout } from "../../supabase/functions/command-center/provider-http";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("STINGER provider request timeout", () => {
  it("returns successful provider responses and passes an abort signal", async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", mockFetch);

    const response = await fetchModelWithTimeout("https://provider.invalid", { method: "POST" }, 100);
    expect(response.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledOnce();
    expect(mockFetch.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("aborts a provider request that exceeds its deadline", async () => {
    const mockFetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      }),
    );
    vi.stubGlobal("fetch", mockFetch);

    await expect(fetchModelWithTimeout("https://provider.invalid", {}, 5))
      .rejects.toThrow("O provedor de IA excedeu o tempo limite");
  });

  it("keeps the deadline active while the response body is being read", async () => {
    const mockFetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      const signal = init?.signal;
      return Promise.resolve(new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          signal?.addEventListener("abort", () => controller.error(new DOMException("Aborted", "AbortError")), { once: true });
          controller.enqueue(new TextEncoder().encode("{"));
        },
      }), { status: 200 }));
    });
    vi.stubGlobal("fetch", mockFetch);

    const response = await fetchModelWithTimeout("https://provider.invalid", {}, 10);
    await expect(response.text()).rejects.toThrow();
  });

  it("preserves ordinary network errors when no timeout occurred", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network unavailable")));

    await expect(fetchModelWithTimeout("https://provider.invalid", {}, 100))
      .rejects.toThrow("network unavailable");
  });
});

describe("bounded GitHub and general HTTP requests", () => {
  it("uses a configurable timeout message for non-model APIs", async () => {
    const mockFetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      }),
    );
    vi.stubGlobal("fetch", mockFetch);

    await expect(fetchWithTimeout("https://api.github.invalid", {}, 5, "GitHub timeout"))
      .rejects.toThrow("GitHub timeout");
  });
});
