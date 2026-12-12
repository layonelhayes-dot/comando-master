export type VaultFile = Readonly<{ path: string; content: string }>;
export type IntegrityManifest = Readonly<{
  version: 1; algorithm: "SHA-256";
  entries: readonly { path: string; sha256: string; sizeBytes: number }[];
}>;

const MAX_FILES = 1_000;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const MAX_SIGNED_MANIFEST_BYTES = 512 * 1024;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;

function safePath(path: string): boolean {
  if (typeof path !== "string" || !path.trim() || path.length > 240 || /[\x00-\x1f\x7f]/.test(path)) return false;
  if (path.startsWith("/") || /^[A-Za-z]:/.test(path) || path.includes("\\") || path.includes(":")) return false;
  return path.split("/").every((part) =>
    part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git"
    && !part.endsWith(".") && !part.endsWith(" ") && !WINDOWS_RESERVED.test(part));
}

function validateFiles(files: readonly VaultFile[]): string[] {
  if (!Array.isArray(files)) return ["Vault files must be an array."];
  if (files.length > MAX_FILES) return ["Vault file count exceeds 1000."];
  const errors: string[] = [];
  const paths = new Set<string>();
  let totalBytes = 0;
  for (const file of files) {
    if (!file || typeof file !== "object" || !safePath(file.path) || typeof file.content !== "string") {
      errors.push("Vault contains an invalid file or unsafe path.");
      continue;
    }
    const pathKey = file.path.normalize("NFC").toLowerCase();
    if (paths.has(pathKey)) errors.push("Duplicate or case-colliding file path in integrity manifest.");
    paths.add(pathKey);
    if (file.content.length > MAX_FILE_BYTES) {
      errors.push(`Vault file exceeds 2 MiB: ${file.path}`);
      continue;
    }
    const bytes = new TextEncoder().encode(file.content).length;
    if (bytes > MAX_FILE_BYTES) {
      errors.push(`Vault file exceeds 2 MiB: ${file.path}`);
      continue;
    }
    if (totalBytes + bytes > MAX_TOTAL_BYTES) {
      errors.push("Vault input exceeds 10 MiB.");
      break;
    }
    totalBytes += bytes;
  }
  return errors;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function sha256Hex(value: string): Promise<string> {
  if (typeof value !== "string") throw new Error("SHA-256 input must be text.");
  if (value.length > MAX_FILE_BYTES) throw new Error("SHA-256 input exceeds the 2 MiB limit.");
  const bytes = new TextEncoder().encode(value);
  if (bytes.length > MAX_FILE_BYTES) throw new Error("SHA-256 input exceeds the 2 MiB limit.");
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto SHA-256 is unavailable in this runtime.");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function createIntegrityManifest(files: readonly VaultFile[]): Promise<IntegrityManifest> {
  const errors = validateFiles(files);
  if (errors.length) throw new Error(errors.join(" "));
  const entries = await Promise.all([...files].sort((a, b) => a.path.localeCompare(b.path)).map(async (file) => ({
    path: file.path,
    sha256: await sha256Hex(file.content),
    sizeBytes: new TextEncoder().encode(file.content).length,
  })));
  return { version: 1, algorithm: "SHA-256", entries };
}

export async function verifyIntegrityManifest(files: readonly VaultFile[], manifest: IntegrityManifest) {
  const errors = validateFiles(files);
  if (errors.length) return { valid: false, checked: 0, errors };
  if (!isRecord(manifest) || !Array.isArray(manifest.entries)) {
    return { valid: false, checked: 0, errors: ["Integrity manifest is invalid."] };
  }
  if (manifest.version !== 1 || manifest.algorithm !== "SHA-256") {
    errors.push("Unsupported integrity manifest version or algorithm.");
  }
  if (manifest.entries.length > MAX_FILES) {
    return { valid: false, checked: 0, errors: [...errors, "Integrity manifest exceeds 1000 entries."] };
  }

  const expected = new Map<string, { path: string; sha256: string; sizeBytes: number }>();
  const manifestPathKeys = new Set<string>();
  for (const raw of manifest.entries) {
    if (!isRecord(raw) || typeof raw.path !== "string" || !safePath(raw.path)
      || typeof raw.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(raw.sha256)
      || !Number.isSafeInteger(raw.sizeBytes) || (raw.sizeBytes as number) < 0) {
      errors.push("Integrity manifest contains an invalid entry.");
      continue;
    }
    const key = raw.path.normalize("NFC").toLowerCase();
    if (manifestPathKeys.has(key)) {
      errors.push("Integrity manifest contains duplicate or case-colliding paths.");
      continue;
    }
    manifestPathKeys.add(key);
    expected.set(raw.path, { path: raw.path, sha256: raw.sha256, sizeBytes: raw.sizeBytes as number });
  }
  if (expected.size !== manifest.entries.length) {
    return { valid: false, checked: 0, errors };
  }

  const actual = new Map(files.map((file) => [file.path, file]));
  for (const [path, entry] of expected) {
    const file = actual.get(path);
    if (!file) {
      errors.push(`Missing file: ${path}`);
      continue;
    }
    const bytes = new TextEncoder().encode(file.content).length;
    if (bytes !== entry.sizeBytes) {
      errors.push(`Size mismatch: ${path}`);
      continue;
    }
    if (await sha256Hex(file.content) !== entry.sha256) errors.push(`Integrity mismatch: ${path}`);
  }
  for (const path of actual.keys()) if (!expected.has(path)) errors.push(`Unexpected file: ${path}`);
  return { valid: errors.length === 0, checked: actual.size, errors };
}

export function validateRestorePlan(items: readonly {
  sourcePath: string; targetPath: string; expectedHash: string; actualHash: string;
}[]) {
  const errors: string[] = [];
  if (!Array.isArray(items) || items.length > MAX_FILES) {
    return { valid: false, items: [], errors: ["Restore plan must contain at most 1000 items."], requiresOwnerApproval: true };
  }
  const targets = new Set<string>();
  const normalizedItems: Array<{ sourcePath: string; targetPath: string; expectedHash: string; actualHash: string; action: "preflight-only" }> = [];
  for (const item of items) {
    if (!isRecord(item)) {
      errors.push("Unsafe or malformed restore item.");
      continue;
    }
    const sourcePath = item.sourcePath;
    const targetPath = item.targetPath;
    const expectedHash = item.expectedHash;
    const actualHash = item.actualHash;
    if (typeof sourcePath !== "string" || typeof targetPath !== "string"
      || typeof expectedHash !== "string" || typeof actualHash !== "string"
      || !safePath(sourcePath) || !safePath(targetPath)) {
      errors.push("Unsafe or malformed restore item.");
      continue;
    }
    const targetKey = targetPath.normalize("NFC").toLowerCase();
    if (targets.has(targetKey)) errors.push("Duplicate or case-colliding restore target.");
    targets.add(targetKey);
    if (!/^[a-f0-9]{64}$/i.test(expectedHash) || !/^[a-f0-9]{64}$/i.test(actualHash)
      || expectedHash.toLowerCase() !== actualHash.toLowerCase()) {
      errors.push(`Restore hash mismatch: ${targetPath}`);
      continue;
    }
    normalizedItems.push({ sourcePath, targetPath, expectedHash: expectedHash.toLowerCase(), actualHash: actualHash.toLowerCase(), action: "preflight-only" });
  }
  return {
    valid: errors.length === 0,
    items: normalizedItems,
    errors,
    requiresOwnerApproval: true,
  };
}


export type VaultBackupMetadata = Readonly<{
  project: string;
  branch: string;
  headSha: string;
  createdAt: string;
}>;

export type EncryptedVaultBackup = Readonly<{
  version: 1;
  kdf: "PBKDF2-SHA256";
  iterations: 310_000;
  cipher: "AES-256-GCM";
  salt: string;
  iv: string;
  ciphertext: string;
}>;

const BACKUP_ITERATIONS = 310_000;
const MAX_BACKUP_CIPHERTEXT_BYTES = 15 * 1024 * 1024;
const BACKUP_AAD = new TextEncoder().encode("KSI-KS-V-BACKUP-v1");
const BACKUP_REPOSITORY = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const BACKUP_BRANCH = /^[A-Za-z0-9._/-]{1,255}$/;
const BACKUP_SHA = /^[a-f0-9]{40}$/;

function validateBackupMetadata(value: unknown): VaultBackupMetadata | null {
  if (!isRecord(value) || typeof value.project !== "string" || !BACKUP_REPOSITORY.test(value.project)
    || value.project.split("/").some(part => part === "." || part === "..")
    || typeof value.branch !== "string" || !BACKUP_BRANCH.test(value.branch)
    || value.branch.startsWith("/") || value.branch.endsWith("/") || value.branch.includes("..")
    || value.branch.includes("//") || value.branch.endsWith(".lock") || value.branch.includes("@{")
    || typeof value.headSha !== "string" || !BACKUP_SHA.test(value.headSha)
    || typeof value.createdAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.createdAt)
    || !Number.isFinite(Date.parse(value.createdAt))
    || new Date(value.createdAt).toISOString() !== value.createdAt) return null;
  return Object.freeze({
    project: value.project,
    branch: value.branch,
    headSha: value.headSha,
    createdAt: value.createdAt,
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  return btoa(binary);
}

function base64ToBytes(value: string, maxBytes: number): Uint8Array<ArrayBuffer> {
  if (typeof value !== "string" || !value || value.length > Math.ceil(maxBytes * 4 / 3) + 8
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("Encrypted backup contains invalid base64 data.");
  }
  const binary = atob(value);
  if (binary.length > maxBytes) throw new Error("Encrypted backup exceeds its supported size.");
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function deriveBackupKey(passphrase: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (typeof passphrase !== "string" || passphrase.length < 16 || passphrase.length > 256) {
    throw new Error("Backup passphrase must contain between 16 and 256 characters.");
  }
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto backup encryption is unavailable in this runtime.");
  const material = await globalThis.crypto.subtle.importKey(
    "raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"],
  );
  return globalThis.crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: BACKUP_ITERATIONS },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Creates a portable encrypted backup package. The passphrase is never stored;
 * the caller is responsible for keeping it separately and securely.
 */
export async function encryptVaultBackup(
  files: readonly VaultFile[],
  passphrase: string,
  metadata?: VaultBackupMetadata,
): Promise<EncryptedVaultBackup> {
  const manifest = await createIntegrityManifest(files);
  const normalizedMetadata = metadata === undefined ? undefined : validateBackupMetadata(metadata);
  if (metadata !== undefined && !normalizedMetadata) throw new Error("Vault backup provenance metadata is invalid.");
  const plaintext = new TextEncoder().encode(JSON.stringify({
    version: 1, manifest, files, ...(normalizedMetadata ? { metadata: normalizedMetadata } : {}),
  }));
  if (plaintext.byteLength > MAX_TOTAL_BYTES + MAX_SIGNED_MANIFEST_BYTES) {
    throw new Error("Vault backup payload exceeds its supported size.");
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const key = await deriveBackupKey(passphrase, salt);
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: BACKUP_AAD, tagLength: 128 },
    key,
    plaintext,
  );
  const ciphertext = new Uint8Array(encrypted);
  if (ciphertext.byteLength > MAX_BACKUP_CIPHERTEXT_BYTES) {
    throw new Error("Encrypted backup exceeds its supported size.");
  }
  return {
    version: 1,
    kdf: "PBKDF2-SHA256",
    iterations: BACKUP_ITERATIONS,
    cipher: "AES-256-GCM",
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(ciphertext),
  };
}

/** Decrypts and integrity-checks a portable backup without writing files. */
export async function decryptVaultBackup(
  backup: unknown,
  passphrase: string,
): Promise<{ files: VaultFile[]; manifest: IntegrityManifest; metadata?: VaultBackupMetadata }> {
  if (!isRecord(backup) || backup.version !== 1 || backup.kdf !== "PBKDF2-SHA256"
    || backup.iterations !== BACKUP_ITERATIONS || backup.cipher !== "AES-256-GCM"
    || typeof backup.salt !== "string" || typeof backup.iv !== "string"
    || typeof backup.ciphertext !== "string") {
    throw new Error("Encrypted backup format is unsupported or malformed.");
  }
  const salt = base64ToBytes(backup.salt, 16);
  const iv = base64ToBytes(backup.iv, 12);
  const ciphertext = base64ToBytes(backup.ciphertext, MAX_BACKUP_CIPHERTEXT_BYTES);
  if (salt.byteLength !== 16 || iv.byteLength !== 12 || ciphertext.byteLength < 17) {
    throw new Error("Encrypted backup cryptographic parameters are invalid.");
  }
  const key = await deriveBackupKey(passphrase, salt);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: BACKUP_AAD, tagLength: 128 },
      key,
      ciphertext,
    );
  } catch {
    throw new Error("Backup authentication failed. Check the passphrase and package integrity.");
  }
  if (plaintext.byteLength > MAX_TOTAL_BYTES + MAX_SIGNED_MANIFEST_BYTES) {
    throw new Error("Decrypted backup exceeds its supported size.");
  }
  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plaintext));
  } catch {
    throw new Error("Decrypted backup payload is not valid UTF-8 JSON.");
  }
  if (!isRecord(payload) || payload.version !== 1 || !Array.isArray(payload.files)
    || !isRecord(payload.manifest)) {
    throw new Error("Decrypted backup payload is malformed.");
  }
  const files = payload.files as VaultFile[];
  const manifest = payload.manifest as IntegrityManifest;
  const metadata = payload.metadata === undefined ? undefined : validateBackupMetadata(payload.metadata);
  if (payload.metadata !== undefined && !metadata) throw new Error("Decrypted backup provenance metadata is invalid.");
  const integrity = await verifyIntegrityManifest(files, manifest);
  if (!integrity.valid) throw new Error("Decrypted backup failed integrity verification: " + integrity.errors.join(" "));
  return { files, manifest, ...(metadata ? { metadata } : {}) };
}

export type SignedIntegrityManifest = Readonly<{
  version: 1;
  manifest: IntegrityManifest;
  signature: Readonly<{
    algorithm: "ECDSA-P256-SHA256";
    keyId: string;
    value: string;
  }>;
}>;

function canonicalPublicJwk(jwk: JsonWebKey): string {
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || typeof jwk.x !== "string" || typeof jwk.y !== "string") {
    throw new Error("KS-V signing key must be an ECDSA P-256 public key.");
  }
  return JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
}

function normalizeSignedManifest(value: unknown): { manifest: IntegrityManifest; payload: Uint8Array<ArrayBuffer> } | null {
  try {
    if (!isRecord(value) || value.version !== 1 || !isRecord(value.manifest)) return null;
    const raw = value.manifest;
    if (raw.version !== 1 || raw.algorithm !== "SHA-256" || !Array.isArray(raw.entries)
      || raw.entries.length > MAX_FILES) return null;
    const paths = new Set<string>();
    const entries: Array<{ path: string; sha256: string; sizeBytes: number }> = [];
    for (const entry of raw.entries) {
      if (!isRecord(entry) || typeof entry.path !== "string" || !safePath(entry.path)
        || typeof entry.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(entry.sha256)
        || !Number.isSafeInteger(entry.sizeBytes) || (entry.sizeBytes as number) < 0
        || (entry.sizeBytes as number) > MAX_FILE_BYTES) return null;
      const pathKey = entry.path.normalize("NFC").toLowerCase();
      if (paths.has(pathKey)) return null;
      paths.add(pathKey);
      entries.push({ path: entry.path, sha256: entry.sha256, sizeBytes: entry.sizeBytes as number });
    }
    const manifest: IntegrityManifest = { version: 1, algorithm: "SHA-256", entries };
    const encoded = new TextEncoder().encode(JSON.stringify({ version: 1, manifest }));
    if (encoded.byteLength > MAX_SIGNED_MANIFEST_BYTES) return null;
    const payload = new Uint8Array(new ArrayBuffer(encoded.byteLength));
    payload.set(encoded);
    return { manifest, payload };
  } catch {
    return null;
  }
}

function signedManifestPayload(manifest: IntegrityManifest): Uint8Array<ArrayBuffer> {
  const normalized = normalizeSignedManifest({ version: 1, manifest });
  if (!normalized) throw new Error("Signed integrity manifest is invalid or exceeds its size limit.");
  return normalized.payload;
}

function isP256Key(key: CryptoKey | null | undefined, usage: "sign" | "verify"): boolean {
  return !!key && key.algorithm.name === "ECDSA"
    && "namedCurve" in key.algorithm && key.algorithm.namedCurve === "P-256"
    && key.usages.includes(usage);
}

export async function generateVaultSigningKeyPair(): Promise<CryptoKeyPair> {
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto signing is unavailable in this runtime.");
  return globalThis.crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  ) as Promise<CryptoKeyPair>;
}

/**
 * Signs an integrity manifest with a caller-managed private key.
 * The private key is never embedded in the manifest or persisted by KS-V.
 */
export async function createSignedIntegrityManifest(
  files: readonly VaultFile[],
  keyPair: CryptoKeyPair,
): Promise<SignedIntegrityManifest> {
  if (!isP256Key(keyPair?.privateKey, "sign") || keyPair.privateKey.extractable
    || !isP256Key(keyPair?.publicKey, "verify")) {
    throw new Error("A non-exportable ECDSA P-256 private key and matching public key are required.");
  }
  const publicJwk = await globalThis.crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const keyId = await sha256Hex(canonicalPublicJwk(publicJwk));
  const manifest = await createIntegrityManifest(files);
  const signature = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    keyPair.privateKey,
    signedManifestPayload(manifest),
  );
  const value = btoa(String.fromCharCode(...new Uint8Array(signature)));
  return {
    version: 1,
    manifest,
    signature: { algorithm: "ECDSA-P256-SHA256", keyId, value },
  };
}

/**
 * Verifies both the detached signature and the file hashes.
 * The trusted public key must come from a separately trusted source;
 * a public key embedded in an untrusted manifest is not sufficient.
 */
export async function verifySignedIntegrityManifest(
  files: readonly VaultFile[],
  signed: SignedIntegrityManifest,
  trustedPublicKey: JsonWebKey,
) {
  try {
    if (!isRecord(signed) || signed.version !== 1 || !isRecord(signed.signature)
      || signed.signature.algorithm !== "ECDSA-P256-SHA256"
      || typeof signed.signature.keyId !== "string"
      || typeof signed.signature.value !== "string"
      || signed.signature.value.length > 256) {
      return { valid: false, signatureValid: false, checked: 0, errors: ["Signed integrity manifest is malformed."] };
    }
    const normalized = normalizeSignedManifest({ version: signed.version, manifest: signed.manifest });
    if (!normalized) {
      return { valid: false, signatureValid: false, checked: 0, errors: ["Integrity manifest is invalid or exceeds its validation limits."] };
    }
    const keyId = await sha256Hex(canonicalPublicJwk(trustedPublicKey));
    if (keyId !== signed.signature.keyId) {
      return { valid: false, signatureValid: false, checked: 0, errors: ["Trusted signing key does not match the manifest key id."] };
    }
    const key = await globalThis.crypto.subtle.importKey(
      "jwk", trustedPublicKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"],
    );
    if (!isP256Key(key, "verify")) {
      return { valid: false, signatureValid: false, checked: 0, errors: ["Trusted key is not a valid ECDSA P-256 verification key."] };
    }
    const decoded = Uint8Array.from(atob(signed.signature.value), character => character.charCodeAt(0));
    if (decoded.byteLength !== 64) throw new Error("Invalid ECDSA signature size.");
    const signatureValid = await globalThis.crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" }, key, decoded, normalized.payload,
    );
    if (!signatureValid) {
      return { valid: false, signatureValid: false, checked: 0, errors: ["Integrity manifest signature verification failed."] };
    }
    const integrity = await verifyIntegrityManifest(files, normalized.manifest);
    return { valid: integrity.valid, signatureValid: true, checked: integrity.checked, errors: integrity.errors };
  } catch {
    return { valid: false, signatureValid: false, checked: 0, errors: ["Signed integrity manifest or trusted key could not be safely verified."] };
  }
}


/** Verifies signed backup contents and a restore plan without writing any files. */
export async function verifySignedRestorePreflight(
  files: readonly VaultFile[],
  signed: SignedIntegrityManifest,
  trustedPublicKey: JsonWebKey,
  items: readonly { sourcePath: string; targetPath: string; expectedHash: string; actualHash: string }[],
) {
  const integrity = await verifySignedIntegrityManifest(files, signed, trustedPublicKey);
  const restorePlan = validateRestorePlan(items);
  return {
    valid: integrity.valid && restorePlan.valid,
    signatureValid: integrity.signatureValid,
    integrity,
    restorePlan,
    requiresOwnerApproval: true as const,
    action: "preflight-only" as const,
  };
}
