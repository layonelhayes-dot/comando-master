import { describe, expect, it } from "vitest";
import { isKsCapability, isKsCapabilityGranted, validateKsiAppManifest } from "../lib/ks-c/app-manifest";

const manifest = (overrides: Record<string, unknown> = {}) => ({
  id: "com.ksi.demo",
  version: "1.0.0",
  displayName: "KSI Demo",
  target: "native-android",
  minimumKsiApi: "1.0.0",
  requestedCapabilities: ["storage.read", "camera.permission"],
  ...overrides,
});

describe("KS-C app manifest validation", () => {
  it("accepts a bounded manifest with known unique capabilities", () => {
    expect(validateKsiAppManifest(manifest())).toBe(true);
  });

  it("rejects malformed roots, identifiers, versions and targets", () => {
    expect(validateKsiAppManifest(null)).toBe(false);
    expect(validateKsiAppManifest([])).toBe(false);
    expect(validateKsiAppManifest(manifest({ id: "Invalid_ID" }))).toBe(false);
    expect(validateKsiAppManifest(manifest({ id: "com..ksi.demo" }))).toBe(false);
    expect(validateKsiAppManifest(manifest({ id: "com.-ksi.demo" }))).toBe(false);
    expect(validateKsiAppManifest(manifest({ version: "1.0" }))).toBe(false);
    expect(validateKsiAppManifest(manifest({ version: "01.0.0" }))).toBe(false);
    expect(validateKsiAppManifest(manifest({ version: "1.0.0-01" }))).toBe(false);
    expect(validateKsiAppManifest(manifest({ version: "1.0.0+" }))).toBe(false);
    expect(validateKsiAppManifest(manifest({ version: "1.2.3-beta.1+build.7" }))).toBe(true);
    expect(validateKsiAppManifest(manifest({ target: "unknown" }))).toBe(false);
  });

  it("rejects control characters and oversized metadata", () => {
    expect(validateKsiAppManifest(manifest({ displayName: "KSI\nInjected" }))).toBe(false);
    expect(validateKsiAppManifest(manifest({ displayName: "x".repeat(61) }))).toBe(false);
    expect(validateKsiAppManifest(manifest({ version: "1".repeat(65) + ".0.0" }))).toBe(false);
  });

  it("rejects unknown and duplicate capabilities", () => {
    expect(validateKsiAppManifest(manifest({ requestedCapabilities: ["storage.read", "admin"] }))).toBe(false);
    expect(validateKsiAppManifest(manifest({ requestedCapabilities: ["storage.read", "storage.read"] }))).toBe(false);
  });

  it("fails closed when runtime capability grants are malformed", () => {
    expect(isKsCapability("network.read")).toBe(true);
    expect(isKsCapability("root.shell")).toBe(false);
    expect(isKsCapabilityGranted("storage.read", ["storage.read"])).toBe(true);
    expect(isKsCapabilityGranted("storage.read", ["storage.read", "unknown"] as never)).toBe(false);
    expect(isKsCapabilityGranted("storage.read", null as never)).toBe(false);
  });
});
