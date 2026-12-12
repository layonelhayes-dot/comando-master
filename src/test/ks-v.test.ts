import { describe, expect, it, beforeAll } from "vitest";
import { webcrypto } from "node:crypto";
beforeAll(() => { Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true }); });
import {
  createIntegrityManifest,
  encryptVaultBackup,
  decryptVaultBackup,
  createSignedIntegrityManifest,
  generateVaultSigningKeyPair,
  sha256Hex,
  validateRestorePlan,
  verifyIntegrityManifest,
  verifySignedIntegrityManifest,
  verifySignedRestorePreflight,
} from "../lib/specialists/ks-v";

describe("KS-V", () => {
  it("creates and verifies SHA-256 integrity manifests", async () => {
    const files = [{ path: "src/a.ts", content: "hello" }, { path: "README.md", content: "KSI" }];
    const manifest = await createIntegrityManifest(files);
    expect(await verifyIntegrityManifest(files, manifest)).toMatchObject({ valid: true, checked: 2 });
    expect(await sha256Hex("hello")).toHaveLength(64);
  });


  it("exports and restores a password-encrypted portable backup with integrity verification", async () => {
    const files = [
      { path: "src/main.ts", content: "export const ksi = true;" },
      { path: "docs/readme.md", content: "private project data" },
    ];
    const metadata = {
      project: "owner/project",
      branch: "main",
      headSha: "a".repeat(40),
      createdAt: "2026-12-12T02:00:00.000Z",
    };
    const backup = await encryptVaultBackup(files, "a-strong-backup-passphrase", metadata);
    expect(backup).toMatchObject({
      version: 1, kdf: "PBKDF2-SHA256", iterations: 310_000, cipher: "AES-256-GCM",
    });
    expect(JSON.stringify(backup)).not.toContain("private project data");
    const restored = await decryptVaultBackup(backup, "a-strong-backup-passphrase");
    expect(restored.files).toEqual(files);
    expect(restored.metadata).toEqual(metadata);
    expect(await verifyIntegrityManifest(restored.files, restored.manifest)).toMatchObject({ valid: true, checked: 2 });
  });


  it("rejects invalid or path-like project provenance before encryption", async () => {
    await expect(encryptVaultBackup(
      [{ path: "safe.txt", content: "x" }],
      "another-strong-passphrase",
      { project: "../project", branch: "main", headSha: "a".repeat(40), createdAt: "2026-12-12T02:00:00.000Z" },
    )).rejects.toThrow(/provenance metadata/i);
    await expect(encryptVaultBackup(
      [{ path: "safe.txt", content: "x" }],
      "another-strong-passphrase",
      { project: "owner/project", branch: "../main", headSha: "a".repeat(40), createdAt: "2026-12-12T02:00:00.000Z" },
    )).rejects.toThrow(/provenance metadata/i);
  });

  it("rejects wrong passphrases, tampered ciphertext and unsupported backup parameters", async () => {
    const backup = await encryptVaultBackup([{ path: "safe.txt", content: "confidential" }], "another-strong-passphrase");
    await expect(decryptVaultBackup(backup, "incorrect-passphrase")).rejects.toThrow(/authentication failed/i);
    const changed = { ...backup, ciphertext: backup.ciphertext.slice(0, -4) + "AAAA" };
    await expect(decryptVaultBackup(changed, "another-strong-passphrase")).rejects.toThrow();
    await expect(decryptVaultBackup({ ...backup, iterations: 1 }, "another-strong-passphrase")).rejects.toThrow(/unsupported/i);
    await expect(decryptVaultBackup(backup, "short")).rejects.toThrow(/16 and 256/i);
  });

  it("generates a non-exportable private signing key and keeps the public key exportable", async () => {
    const pair = await generateVaultSigningKeyPair();
    expect(pair.privateKey.extractable).toBe(false);
    expect(pair.publicKey.extractable).toBe(true);
    await expect(webcrypto.subtle.exportKey("pkcs8", pair.privateKey)).rejects.toThrow();
    await expect(webcrypto.subtle.exportKey("jwk", pair.publicKey)).resolves.toMatchObject({ kty: "EC", crv: "P-256" });
  });

  it("rejects non-P-256 signing keys", async () => {
    const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-384" }, false, ["sign", "verify"]) as CryptoKeyPair;
    await expect(createSignedIntegrityManifest([{ path: "a.txt", content: "x" }], pair)).rejects.toThrow(/P-256/i);
  });

  it("signs manifests with a detached key and rejects tampering or an untrusted key", async () => {
    const files = [{ path: "src/core.ts", content: "export const ksi = true;" }];
    const keyPair = await generateVaultSigningKeyPair();
    const publicJwk = await webcrypto.subtle.exportKey("jwk", keyPair.publicKey);
    const signed = await createSignedIntegrityManifest(files, keyPair);

    await expect(verifySignedIntegrityManifest(files, signed, publicJwk))
      .resolves.toMatchObject({ valid: true, signatureValid: true, checked: 1 });

    const tampered = {
      ...signed,
      manifest: {
        ...signed.manifest,
        entries: signed.manifest.entries.map(entry => ({ ...entry, sha256: "0".repeat(64) })),
      },
    };
    await expect(verifySignedIntegrityManifest(files, tampered, publicJwk))
      .resolves.toMatchObject({ valid: false, signatureValid: false });

    const otherKey = await generateVaultSigningKeyPair();
    const otherPublicJwk = await webcrypto.subtle.exportKey("jwk", otherKey.publicKey);
    await expect(verifySignedIntegrityManifest(files, signed, otherPublicJwk))
      .resolves.toMatchObject({ valid: false, signatureValid: false });
  });


  it("requires a trusted signed manifest before accepting a restore preflight", async () => {
    const files = [{ path: "src/restore.ts", content: "export const restore = true;" }];
    const keyPair = await generateVaultSigningKeyPair();
    const publicJwk = await webcrypto.subtle.exportKey("jwk", keyPair.publicKey);
    const signed = await createSignedIntegrityManifest(files, keyPair);
    const hash = signed.manifest.entries[0]!.sha256;
    const items = [{ sourcePath: "src/restore.ts", targetPath: "src/restore.ts", expectedHash: hash, actualHash: hash }];

    await expect(verifySignedRestorePreflight(files, signed, publicJwk, items))
      .resolves.toMatchObject({ valid: true, signatureValid: true, requiresOwnerApproval: true, action: "preflight-only" });

    const tampered = { ...signed, manifest: { ...signed.manifest, entries: [] } };
    await expect(verifySignedRestorePreflight(files, tampered, publicJwk, items))
      .resolves.toMatchObject({ valid: false, signatureValid: false, requiresOwnerApproval: true });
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

  it("rejects oversized or malformed signed manifests before cryptographic verification", async () => {
    const pair = await generateVaultSigningKeyPair();
    const publicJwk = await webcrypto.subtle.exportKey("jwk", pair.publicKey);
    const signed = await createSignedIntegrityManifest([{ path: "a.txt", content: "x" }], pair);
    const excessive = { ...signed, manifest: { version: 1, algorithm: "SHA-256", entries: Array.from({ length: 1001 }, (_, i) => ({
      path: `f${i}.txt`, sha256: "a".repeat(64), sizeBytes: 1,
    })) } };
    await expect(verifySignedIntegrityManifest([], excessive as never, publicJwk)).resolves.toMatchObject({ valid: false, signatureValid: false, checked: 0 });
    const invalidSize = { ...signed, manifest: { ...signed.manifest, entries: [{ ...signed.manifest.entries[0]!, sizeBytes: Number.MAX_SAFE_INTEGER }] } };
    await expect(verifySignedIntegrityManifest([], invalidSize as never, publicJwk)).resolves.toMatchObject({ valid: false, signatureValid: false, checked: 0 });
    await expect(verifySignedIntegrityManifest([], null as never, publicJwk)).resolves.toMatchObject({ valid: false, signatureValid: false, checked: 0 });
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
