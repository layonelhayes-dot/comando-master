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

describe("KS-C immutable project build contract", () => {
  const validRequest = {
    sourceRepository: "owner/repository",
    sourceCommitSha: "A".repeat(40),
    sourcePath: "apps/mobile",
    platform: "android",
    variant: "debug",
    appName: "Meu Aplicativo",
    applicationId: "com.exemplo.app",
  };

  it("accepts an immutable repository SHA and normalizes its value", async () => {
    const { validateKsiProjectBuildRequest } = await import("../lib/ks-c/builds");
    const result = validateKsiProjectBuildRequest(validRequest);
    expect(result.valid).toBe(true);
    expect(result.normalized?.sourceCommitSha).toBe("a".repeat(40));
    expect(result.normalized?.sourcePath).toBe("apps/mobile");
  });

  it("rejects mutable refs, invalid repositories and path traversal", async () => {
    const { validateKsiProjectBuildRequest } = await import("../lib/ks-c/builds");
    for (const patch of [
      { sourceCommitSha: "main" },
      { sourceRepository: "../private" },
      { sourcePath: "../secret" },
      { sourcePath: "apps/../../private" },
      { platform: "capacitor-windows" },
      { variant: "production" },
    ]) {
      expect(validateKsiProjectBuildRequest({ ...validRequest, ...patch }).valid).toBe(false);
    }
  });

  it("supports Android, iOS and Windows target contracts", async () => {
    const { validateKsiProjectBuildRequest } = await import("../lib/ks-c/builds");
    for (const platform of ["android", "ios", "windows"]) {
      expect(validateKsiProjectBuildRequest({ ...validRequest, platform }).valid).toBe(true);
    }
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
