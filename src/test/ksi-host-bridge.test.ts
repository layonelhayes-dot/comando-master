import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { callKsiHost, isKsiHostAvailable } from "../lib/ksi-c/native-bridge";

type TestHost = {
  listeners: Array<(event: { data: unknown }) => void>;
  addEventListener: (type: "message", listener: (event: { data: unknown }) => void) => void;
  postMessage: (message: string) => void;
};

const host: TestHost = {
  listeners: [],
  addEventListener(_type, listener) { host.listeners.push(listener); },
  postMessage(message) {
    const request = JSON.parse(message) as { id: string; method: string; args: Record<string, unknown> };
    queueMicrotask(() => {
      const data = JSON.stringify(request.args.fail === true
        ? { id: request.id, ok: false, error: "Expected test failure" }
        : { id: request.id, ok: true, result: { received: request.args } });
      host.listeners.forEach(listener => listener({ data }));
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
    await expect(callKsiHost<{ received: { value: number } }>("device.info", { value: 42 }))
      .resolves.toEqual({ received: { value: 42 } });
  });

  it("rejects host errors instead of silently accepting them", async () => {
    await expect(callKsiHost("network.status", { fail: true })).rejects.toThrow("Expected test failure");
  });
  it("blocks unknown host methods and oversized payloads before transport", async () => {
    await expect(callKsiHost("arbitrary.method")).rejects.toThrow("method is not allowed");
    await expect(callKsiHost("file.write", { data: "x".repeat(170_000) })).rejects.toThrow("size limit");
  });

});
