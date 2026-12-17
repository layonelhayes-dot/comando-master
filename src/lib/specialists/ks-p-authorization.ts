import { validatePhantomAuthorization, type PhantomAuthorization } from "./ks-p";

export type SignedPhantomAuthorization = Readonly<{
  version: 1;
  authorization: PhantomAuthorization;
  signature: Readonly<{
    algorithm: "ECDSA-P256-SHA256";
    keyId: string;
    value: string;
  }>;
}>;

const DOMAIN = "KSI-KS-P-PHANTOM-AUTHORIZATION-v1";
const SAFE_KEY_ID = /^[a-f0-9]{64}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function canonicalPublicJwk(jwk: JsonWebKey): string {
  if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256"
    || typeof jwk.x !== "string" || typeof jwk.y !== "string"
    || !/^[A-Za-z0-9_-]{43}$/.test(jwk.x) || !/^[A-Za-z0-9_-]{43}$/.test(jwk.y)
    || jwk.d !== undefined) {
    throw new Error("A public ECDSA P-256 JWK without private material is required.");
  }
  return JSON.stringify({ crv: "P-256", kty: "EC", x: jwk.x, y: jwk.y });
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Stable key identifier shared with the KS-P database RPC implementation. */
export async function fingerprintPhantomAuthorizationPublicKey(jwk: JsonWebKey): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto is unavailable in this runtime.");
  return await sha256Hex(canonicalPublicJwk(jwk));
}

function canonicalAuthorization(value: unknown, now: number): { authorization: PhantomAuthorization; payload: Uint8Array<ArrayBuffer> } {
  const validation = validatePhantomAuthorization(value, now);
  if (!validation.valid) throw new Error("Authorization is structurally invalid: " + validation.errors.join(" "));
  if (!validation.active) throw new Error("Only an active authorization can be signed or accepted.");
  const raw = value as PhantomAuthorization;
  const authorization: PhantomAuthorization = {
    id: raw.id,
    ownerId: raw.ownerId,
    purpose: raw.purpose.trim(),
    targetKind: raw.targetKind,
    targetAssetIds: [...raw.targetAssetIds].sort(),
    excludedAssetIds: [...raw.excludedAssetIds].sort(),
    allowedTechniques: [...raw.allowedTechniques].sort(),
    authorizationEvidenceRef: raw.authorizationEvidenceRef,
    ownerApprovalId: raw.ownerApprovalId,
    issuedAt: raw.issuedAt,
    expiresAt: raw.expiresAt,
    maxDurationSeconds: raw.maxDurationSeconds,
  };
  const encoded = new TextEncoder().encode(JSON.stringify({ domain: DOMAIN, version: 1, authorization }));
  if (encoded.byteLength > 64 * 1024) throw new Error("Authorization payload exceeds the 64 KiB limit.");
  return { authorization, payload: encoded };
}

function isSigningKey(key: CryptoKey | null | undefined, usage: "sign" | "verify"): boolean {
  return !!key && key.algorithm.name === "ECDSA"
    && "namedCurve" in key.algorithm && key.algorithm.namedCurve === "P-256"
    && key.usages.includes(usage);
}

function decodeSignature(value: unknown): Uint8Array<ArrayBuffer> {
  if (typeof value !== "string" || value.length > 128 || !BASE64.test(value)) {
    throw new Error("Authorization signature encoding is malformed.");
  }
  const decoded = Uint8Array.from(atob(value), character => character.charCodeAt(0));
  if (decoded.byteLength !== 64) throw new Error("Authorization signature must be a 64-byte ECDSA P-256 signature.");
  return decoded;
}

/** Generates a non-exportable signing key. The caller must securely retain the private CryptoKey. */
export async function generatePhantomAuthorizationKeyPair(): Promise<CryptoKeyPair> {
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto is unavailable in this runtime.");
  return await globalThis.crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"],
  ) as CryptoKeyPair;
}

/** Signs an active authorization. Key custody and approval identity remain external responsibilities. */
export async function signPhantomAuthorization(
  value: unknown,
  keyPair: CryptoKeyPair,
  now: number = Date.now(),
): Promise<SignedPhantomAuthorization> {
  if (!globalThis.crypto?.subtle || !isSigningKey(keyPair?.privateKey, "sign")
    || keyPair.privateKey.extractable || !isSigningKey(keyPair?.publicKey, "verify")) {
    throw new Error("A non-exportable ECDSA P-256 private key and matching public key are required.");
  }
  const { authorization, payload } = canonicalAuthorization(value, now);
  const pairChallenge = new TextEncoder().encode("KSI-KS-P-KEY-PAIR-CHECK-v1");
  const pairSignature = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, keyPair.privateKey, pairChallenge,
  );
  const pairMatches = await globalThis.crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" }, keyPair.publicKey, pairSignature, pairChallenge,
  );
  if (!pairMatches) throw new Error("The supplied ECDSA private and public keys do not form a matching pair.");
  const publicJwk = await globalThis.crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const keyId = await fingerprintPhantomAuthorizationPublicKey(publicJwk);
  const signature = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, keyPair.privateKey, payload,
  );
  const bytes = new Uint8Array(signature);
  const encoded = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
  return {
    version: 1,
    authorization,
    signature: { algorithm: "ECDSA-P256-SHA256", keyId, value: encoded },
  };
}

/**
 * Verifies a detached signature against a separately trusted public key.
 * A key supplied by the untrusted authorization package is never trusted.
 */
export async function verifySignedPhantomAuthorization(
  value: unknown,
  trustedPublicKey: JsonWebKey,
  now: number = Date.now(),
) {
  try {
    if (!globalThis.crypto?.subtle || !value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Signed authorization package is malformed or Web Crypto is unavailable.");
    }
    const signed = value as Record<string, unknown>;
    if (signed.version !== 1 || !signed.signature || typeof signed.signature !== "object" || Array.isArray(signed.signature)) {
      throw new Error("Signed authorization version or signature is invalid.");
    }
    const signature = signed.signature as Record<string, unknown>;
    if (signature.algorithm !== "ECDSA-P256-SHA256" || typeof signature.keyId !== "string"
      || !SAFE_KEY_ID.test(signature.keyId)) {
      throw new Error("Signed authorization metadata is invalid.");
    }
    const { authorization, payload } = canonicalAuthorization(signed.authorization, now);
    const keyId = await fingerprintPhantomAuthorizationPublicKey(trustedPublicKey);
    if (keyId !== signature.keyId) throw new Error("Authorization signer does not match the trusted key.");
    const key = await globalThis.crypto.subtle.importKey(
      "jwk", trustedPublicKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"],
    );
    if (!isSigningKey(key, "verify")) throw new Error("Trusted key is not a valid ECDSA P-256 public key.");
    const signatureBytes = decodeSignature(signature.value);
    const signatureValid = await globalThis.crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" }, key, signatureBytes, payload,
    );
    if (!signatureValid) throw new Error("Authorization signature verification failed.");
    return { valid: true, active: true, signatureValid: true, keyId, authorization, errors: [] as string[] };
  } catch (error) {
    return {
      valid: false, active: false, signatureValid: false, keyId: null,
      authorization: null,
      errors: [error instanceof Error ? error.message : "Signed authorization could not be verified."],
    };
  }
}
