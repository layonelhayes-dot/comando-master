import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { callKsiHost, isKsiHostAvailable } from "../lib/ksi-c/native-bridge";

type TestHost = {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage: (message: string) => void;
};

const host: TestHost = {
  onmessage: null,
  postMessage(message) {
    const request = JSON.parse(message) as { id: string; method: string; args: Record<string, unknown> };
    queueMicrotask(() => {
      host.onmessage?.(new MessageEvent("message", {
        data: JSON.stringify(request.method === "test.fail"
          ? { id: request.id, ok: false, error: "Expected test failure" }
          : { id: request.id, ok: true, result: { received: request.args } }),
      }));
    });
  },
};

describe("KSI first-party Android host transport", () => {
  beforeAll(() => {
    Object.defineProperty(window, "KSIHost", { configurable: true, value: host });
  });

  afterAll(() => {
    delete window.KSIHost;
  });

  it("detects the injected host and resolves request/response messages", async () => {
    expect(isKsiHostAvailable()).toBe(true);
    await expect(callKsiHost<{ received: { value: number } }>("test.echo", { value: 42 }))
      .resolves.toEqual({ received: { value: 42 } });
  });

  it("rejects host errors instead of silently accepting them", async () => {
    await expect(callKsiHost("test.fail")).rejects.toThrow("Expected test failure");
  });
});
