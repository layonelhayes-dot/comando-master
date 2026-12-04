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

  it("orders modules after their dependencies and rejects missing dependencies", async () => {
    const { getKsiCModuleDefinitions, registerKsiCModule } = await import("../lib/ksi-c/modules");
    registerKsiCModule({ id: "test.consumer", version: "1.0.0", capabilities: [], dependencies: ["test.provider"] });
    registerKsiCModule({ id: "test.provider", version: "1.0.0", capabilities: [] });
    expect(getKsiCModuleDefinitions().map(module => module.id)).toEqual(["test.registry", "test.provider", "test.consumer"]);
    registerKsiCModule({ id: "test.missing", version: "1.0.0", capabilities: [], dependencies: ["test.unknown"] });
    expect(() => getKsiCModuleDefinitions()).toThrow("Missing KSIC module dependency");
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
  it("rejects capabilities outside the KSI contract", () => {
    expect(() => registerKsiCModule({
      id: "test.invalid-capability",
      version: "1.0.0",
      capabilities: ["root.access" as never],
    })).toThrow("Invalid KSIC module capability");
  });

  it("rejects duplicate dependencies", () => {
    expect(() => registerKsiCModule({
      id: "test.duplicate-dependency",
      version: "1.0.0",
      capabilities: [],
      dependencies: ["test.registry", "test.registry"],
    })).toThrow("Duplicate KSIC module dependency");
  });

});
