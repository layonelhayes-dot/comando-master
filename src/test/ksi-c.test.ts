import { describe, expect, it } from "vitest";
import { getKsiCModuleInfo, getKsiCRegisteredCapabilities, registerKsiCModule } from "../lib/ksi-c/modules";

describe("KSIC module registry", () => {
  it("registers a versioned module and exposes its capabilities", () => {
    registerKsiCModule({
      id: "test.registry",
      version: "1.0.0",
      capabilities: ["storage.read", "storage.write"],
    });

    expect(getKsiCModuleInfo()).toEqual([
      expect.objectContaining({
        id: "test.registry",
        version: "1.0.0",
        state: "registered",
        capabilities: ["storage.read", "storage.write"],
      }),
    ]);
    expect(getKsiCRegisteredCapabilities()).toEqual(["storage.read", "storage.write"]);
  });

  it("rejects duplicate module identifiers", () => {
    expect(() => registerKsiCModule({
      id: "test.registry",
      version: "1.0.1",
      capabilities: ["device.read"],
    })).toThrow("already registered");
  });

  it("rejects invalid module identifiers and versions", () => {
    expect(() => registerKsiCModule({
      id: "Invalid Module",
      version: "1.0.0",
      capabilities: [],
    })).toThrow("Invalid KSIC module id");
    expect(() => registerKsiCModule({
      id: "test.bad-version",
      version: "latest",
      capabilities: [],
    })).toThrow("Invalid KSIC module version");
  });
});
