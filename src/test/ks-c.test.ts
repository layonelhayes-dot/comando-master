import { describe, expect, it } from "vitest";
import { createKsiScopedApi } from "../lib/ks-c/api";
import type { KsCCapability } from "../lib/ks-c/contracts";
import { getKsCModuleInfo, getKsCRegisteredCapabilities, registerKsCModule } from "../lib/ks-c/modules";

describe("KS-C module registry", () => {
  it("registers a versioned module and exposes its capabilities", () => {
    registerKsCModule({
      id: "test.registry",
      version: "1.0.0",
      capabilities: ["storage.read", "storage.write"],
    });

    expect(getKsCModuleInfo()).toEqual([
      expect.objectContaining({
        id: "test.registry",
        version: "1.0.0",
        state: "registered",
        capabilities: ["storage.read", "storage.write"],
      }),
    ]);
    expect(getKsCRegisteredCapabilities()).toEqual(["storage.read", "storage.write"]);
  });

  it("rejects duplicate module identifiers", () => {
    expect(() => registerKsCModule({
      id: "test.registry",
      version: "1.0.1",
      capabilities: ["device.read"],
    })).toThrow("already registered");
  });

  it("orders modules after their dependencies and rejects missing dependencies", async () => {
    const { getKsCModuleDefinitions, registerKsCModule } = await import("../lib/ks-c/modules");
    registerKsCModule({ id: "test.consumer", version: "1.0.0", capabilities: [], dependencies: ["test.provider"] });
    registerKsCModule({ id: "test.provider", version: "1.0.0", capabilities: [] });
    expect(getKsCModuleDefinitions().map(module => module.id)).toEqual(["test.registry", "test.provider", "test.consumer"]);
    registerKsCModule({ id: "test.missing", version: "1.0.0", capabilities: [], dependencies: ["test.unknown"] });
    expect(() => getKsCModuleDefinitions()).toThrow("Missing KS-C module dependency");
  });

  it("rejects invalid module identifiers and versions", () => {
    expect(() => registerKsCModule({
      id: "Invalid Module",
      version: "1.0.0",
      capabilities: [],
    })).toThrow("Invalid KS-C module id");
    expect(() => registerKsCModule({
      id: "test.bad-version",
      version: "latest",
      capabilities: [],
    })).toThrow("Invalid KS-C module version");
  });
  it("rejects capabilities outside the KSI contract", () => {
    expect(() => registerKsCModule({
      id: "test.invalid-capability",
      version: "1.0.0",
      capabilities: ["root.access" as never],
    })).toThrow("Invalid KS-C module capability");
  });

  it("rejects duplicate dependencies", () => {
    expect(() => registerKsCModule({
      id: "test.duplicate-dependency",
      version: "1.0.0",
      capabilities: [],
      dependencies: ["test.registry", "test.registry"],
    })).toThrow("Duplicate KS-C module dependency");
  });

  it("snapshots scoped grants and rejects malformed capability lists", () => {
    const grants: KsCCapability[] = ["storage.read"];
    const api = createKsiScopedApi(grants);
    grants.push("camera.capture");
    expect(() => api.camera.capture()).toThrow("capability not granted: camera.capture");
    expect(() => createKsiScopedApi(["root.access" as never])).toThrow("Invalid KSI capability grant list");
    expect(() => createKsiScopedApi(null as never)).toThrow("Invalid KSI capability grant list");
  });

});
