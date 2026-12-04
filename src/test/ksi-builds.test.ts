import { describe, expect, it } from "vitest";
import { validateKsiBuildRequest } from "../lib/ksi-c/builds";
import { createKsiScopedApi } from "../lib/ksi-c/api";
import { isKsiCapabilityGranted, validateKsiAppManifest } from "../lib/ksi-c/app-manifest";

describe("KSIC build request validation", () => {
  it("rejects null and malformed build requests without throwing", () => {
    expect(validateKsiBuildRequest(null as never)).toEqual({
      valid: false,
      errors: ["Solicitação de compilação inválida."],
    });
    expect(validateKsiBuildRequest({ appName: 42, applicationId: null, target: "hybrid" } as never).valid).toBe(false);
  });

  it("accepts hybrid and native Android build targets", () => {
    for (const target of ["hybrid", "native-android"] as const) {
      expect(validateKsiBuildRequest({
        appName: "Meu Aplicativo",
        applicationId: "com.exemplo.app",
        target,
      }).valid).toBe(true);
    }
  });

  it("rejects invalid app names and Android identifiers", () => {
    expect(validateKsiBuildRequest({
      appName: " ",
      applicationId: "com",
      target: "native-android",
    }).valid).toBe(false);
  });
});

describe("KSIC app manifest and capability policy", () => {
  const validManifest = {
    id: "com.exemplo.catalogo",
    version: "1.0.0",
    displayName: "Catálogo",
    target: "native-android" as const,
    minimumKsiApi: "1.0.0",
    requestedCapabilities: ["storage.read", "camera.capture"] as const,
  };

  it("accepts a well-formed manifest and rejects unknown capabilities", () => {
    expect(validateKsiAppManifest(validManifest)).toBe(true);
    expect(validateKsiAppManifest({ ...validManifest, requestedCapabilities: ["root.access"] })).toBe(false);
  });

  it("rejects duplicate capability requests and malformed manifest payloads", () => {
    expect(validateKsiAppManifest({
      ...validManifest,
      requestedCapabilities: ["storage.read", "storage.read"],
    })).toBe(false);
    expect(validateKsiAppManifest({
      ...validManifest,
      requestedCapabilities: [null],
    })).toBe(false);
    expect(validateKsiAppManifest(null)).toBe(false);
  });

  it("blocks native APIs not granted to a generated app", async () => {
    const app = createKsiScopedApi(["storage.read"]);
    await expect(app.storage.get("profile")).rejects.toBeDefined();
    expect(() => app.storage.set("profile", "value")).toThrow("KSI capability not granted: storage.write");
    expect(() => app.device.getInfo()).toThrow("KSI capability not granted: device.read");
  });

  it("uses deny-by-default capability grants", () => {
    expect(isKsiCapabilityGranted("camera.capture", ["storage.read"])).toBe(false);
    expect(isKsiCapabilityGranted("storage.read", ["storage.read"])).toBe(true);
  });
});
