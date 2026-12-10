import { afterEach, describe, expect, it, vi } from "vitest";
import { isKsiHostAvailable, isKsiTauriHostAvailable } from "../lib/ks-c/native-bridge";

describe("KSI native host platform detection", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("recognizes the Windows Tauri adapter", () => {
    vi.stubGlobal("window", {
      KSIHost: {
        platform: "windows-tauri",
        postMessage: vi.fn(),
        addEventListener: vi.fn(),
      },
    });
    expect(isKsiHostAvailable()).toBe(true);
    expect(isKsiTauriHostAvailable()).toBe(true);
  });

  it("keeps the Android WebMessage host distinct from Tauri", () => {
    vi.stubGlobal("window", {
      KSIHost: {
        postMessage: vi.fn(),
        addEventListener: vi.fn(),
      },
    });
    expect(isKsiHostAvailable()).toBe(true);
    expect(isKsiTauriHostAvailable()).toBe(false);
  });

  it("does not treat an ordinary browser as a native host", () => {
    vi.stubGlobal("window", {});
    expect(isKsiHostAvailable()).toBe(false);
    expect(isKsiTauriHostAvailable()).toBe(false);
  });
});
