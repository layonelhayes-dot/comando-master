import { describe, expect, it } from "vitest";
import { validateKsiBuildRequest } from "../lib/ks-c/builds";
import { createKsiScopedApi } from "../lib/ks-c/api";
import { isKsCapabilityGranted, validateKsiAppManifest } from "../lib/ks-c/app-manifest";

describe("KS-C build request validation", () => {
  it("rejects null and malformed build requests without throwing", () => {
    expect(validateKsiBuildRequest(null as never)).toEqual({
      valid: false,
      errors: ["Solicitação de compilação inválida."],
    });
    expect(validateKsiBuildRequest({ appName: 42, applicationId: null, target: "hybrid" } as never).valid).toBe(false);
  });

  it("accepts all supported KS-C platform targets", () => {
    for (const target of ["hybrid", "native-android", "ios", "windows"] as const) {
      expect(validateKsiBuildRequest({
        appName: "Meu Aplicativo",
        applicationId: "com.exemplo.app",
        target,
      }).valid).toBe(true);
    }
  });

  it("rejects invalid app names and reverse-DNS identifiers", () => {
    expect(validateKsiBuildRequest({ appName: " ", applicationId: "com", target: "native-android" }).valid).toBe(false);
  });

  it("requires a full immutable source revision when one is supplied", () => {
    expect(validateKsiBuildRequest({ appName: "App", applicationId: "com.example.app", target: "ios", sourceRevision: "main" }).valid).toBe(false);
    expect(validateKsiBuildRequest({ appName: "App", applicationId: "com.example.app", target: "windows", sourceRevision: "0123456789abcdef0123456789abcdef01234567" }).valid).toBe(true);
  });
});

describe("KS-C app manifest and capability policy", () => {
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
    expect(validateKsiAppManifest({ ...validManifest, target: "ios" })).toBe(true);
    expect(validateKsiAppManifest({ ...validManifest, target: "windows" })).toBe(true);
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

  it("blocks native APIs not granted to a generated app", () => {
    const app = createKsiScopedApi(["storage.read"]);
    expect(() => app.storage.set("profile", "value")).toThrow("KSI capability not granted: storage.write");
    expect(() => app.device.getInfo()).toThrow("KSI capability not granted: device.read");
  });

  it("uses deny-by-default capability grants", () => {
    expect(isKsCapabilityGranted("camera.capture", ["storage.read"])).toBe(false);
    expect(isKsCapabilityGranted("storage.read", ["storage.read"])).toBe(true);
  });
});
