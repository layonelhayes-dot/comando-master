import { describe, expect, it, beforeAll } from "vitest";
import { webcrypto } from "node:crypto";
beforeAll(() => { Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true }); });
import { createIntegrityManifest, sha256Hex, validateRestorePlan, verifyIntegrityManifest } from "../lib/specialists/ks-v";

describe("KS-V", () => {
  it("creates and verifies SHA-256 integrity manifests", async () => {
    const files = [{ path: "src/a.ts", content: "hello" }, { path: "README.md", content: "KSI" }];
    const manifest = await createIntegrityManifest(files);
    expect(await verifyIntegrityManifest(files, manifest)).toMatchObject({ valid: true, checked: 2 });
    expect(await sha256Hex("hello")).toHaveLength(64);
  });

  it("detects changed or missing files", async () => {
    const manifest = await createIntegrityManifest([{ path: "a.txt", content: "one" }]);
    expect(await verifyIntegrityManifest([{ path: "a.txt", content: "two" }], manifest)).toMatchObject({ valid: false });
  });

  it("rejects Git metadata paths, control characters and oversized vault inputs", async () => {
    await expect(createIntegrityManifest([{ path: ".git/config", content: "secret" }])).rejects.toThrow(/unsafe/i);
    await expect(createIntegrityManifest([{ path: "C:/private/secret.txt", content: "secret" }])).rejects.toThrow(/unsafe/i);
    await expect(sha256Hex("x".repeat(2 * 1024 * 1024 + 1))).rejects.toThrow(/2 MiB/i);
    await expect(createIntegrityManifest([{ path: "src/" + String.fromCharCode(0) + "bad", content: "x" }])).rejects.toThrow(/unsafe/i);
    await expect(createIntegrityManifest([{ path: "large.txt", content: "x".repeat(2 * 1024 * 1024 + 1) }])).rejects.toThrow(/2 MiB/i);
    expect(await verifyIntegrityManifest([], null as never)).toMatchObject({ valid: false });
  });

  it("stops before processing excessive file and manifest collections", async () => {
    const excessiveFiles = Array.from({ length: 1001 }, (_, i) => ({ path: `f${i}.txt`, content: "x" }));
    await expect(createIntegrityManifest(excessiveFiles)).rejects.toThrow(/1000/);
    const excessiveManifest = { version: 1, algorithm: "SHA-256", entries: Array.from({ length: 1001 }, () => ({})) };
    expect(await verifyIntegrityManifest([], excessiveManifest as never)).toMatchObject({ valid: false, checked: 0 });
  });

  it("rejects Windows reserved names and case-colliding paths", async () => {
    await expect(createIntegrityManifest([{ path: "CON.txt", content: "x" }])).rejects.toThrow(/unsafe/i);
    await expect(createIntegrityManifest([
      { path: "Data.txt", content: "a" }, { path: "data.txt", content: "b" },
    ])).rejects.toThrow(/case-colliding/i);
  });

  it("rejects traversal and mismatched restore targets", () => {
    expect(validateRestorePlan([{ sourcePath: "../secret", targetPath: "safe.txt", expectedHash: "a".repeat(64), actualHash: "a".repeat(64) }]).valid).toBe(false);
    expect(validateRestorePlan([{ sourcePath: "a.txt", targetPath: "a.txt", expectedHash: "a".repeat(64), actualHash: "b".repeat(64) }]).valid).toBe(false);
    expect(validateRestorePlan([{ sourcePath: "a.txt", targetPath: "a.txt", expectedHash: "A".repeat(64), actualHash: "a".repeat(64) }]).valid).toBe(true);
    expect(validateRestorePlan([null as never])).toMatchObject({ valid: false, items: [] });
    expect(validateRestorePlan([
      { sourcePath: "a.txt", targetPath: "Data.txt", expectedHash: "a".repeat(64), actualHash: "a".repeat(64) },
      { sourcePath: "b.txt", targetPath: "data.txt", expectedHash: "b".repeat(64), actualHash: "b".repeat(64) },
    ]).valid).toBe(false);
  });
});
