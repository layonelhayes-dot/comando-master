import { describe, expect, it, beforeAll } from "vitest";\nimport { webcrypto } from "node:crypto";\nbeforeAll(()=>{Object.defineProperty(globalThis,"crypto",{value:webcrypto,configurable:true});});
import { createIntegrityManifest, sha256Hex, validateRestorePlan, verifyIntegrityManifest } from "../lib/specialists/ks-v";

describe("KS-V", () => {
  it("creates and verifies SHA-256 integrity manifests", async () => {
    const files = [{path:"src/a.ts",content:"hello"},{path:"README.md",content:"KSI"}];
    const manifest = await createIntegrityManifest(files);
    expect(await verifyIntegrityManifest(files,manifest)).toMatchObject({valid:true,checked:2});
    expect(await sha256Hex("hello")).toHaveLength(64);
  });
  it("detects changed or missing files", async () => {
    const manifest = await createIntegrityManifest([{path:"a.txt",content:"one"}]);
    expect(await verifyIntegrityManifest([{path:"a.txt",content:"two"}],manifest)).toMatchObject({valid:false});
  });
  it("rejects traversal and mismatched restore targets", () => {
    expect(validateRestorePlan([{sourcePath:"../secret",targetPath:"safe.txt",expectedHash:"a".repeat(64),actualHash:"a".repeat(64)}]).valid).toBe(false);
    expect(validateRestorePlan([{sourcePath:"a.txt",targetPath:"a.txt",expectedHash:"a".repeat(64),actualHash:"b".repeat(64)}]).valid).toBe(false);
  });
});