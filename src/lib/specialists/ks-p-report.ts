import { fingerprintPhantomAuthorizationPublicKey } from "./ks-p-authorization";
import { buildPhantomCaseTimeline, type PhantomCaseTimelineEvent } from "./ks-p-timeline";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[a-f0-9]{64}$/;
const SAFE_KEY_ID = /^[a-f0-9]{64}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const SIGNATURE_DOMAIN = "KSI-KS-P-PHANTOM-CASE-REPORT-v1";

export type PhantomCaseReport = Readonly<{
  schemaVersion: "ks-p-case-report/v1";
  tenantId: string;
  caseId: string;
  generatedAt: string;
  sourceEventCount: number;
  timelineEventCount: number;
  duplicateCount: number;
  timeline: readonly PhantomCaseTimelineEvent[];
  integrity: Readonly<{ algorithm: "SHA-256"; digest: string }>;
}>;

export type SignedPhantomCaseReport = Readonly<{
  version: 1;
  report: PhantomCaseReport;
  signature: Readonly<{
    algorithm: "ECDSA-P256-SHA256";
    keyId: string;
    value: string;
  }>;
}>;

type PhantomCaseBundle = Parameters<typeof buildPhantomCaseTimeline>[0];

function validTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return Number.NaN;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day && Number.isFinite(Date.parse(value));
}

function canonicalPayload(report: Omit<PhantomCaseReport, "integrity">): string {
  return JSON.stringify({
    schemaVersion: report.schemaVersion,
    tenantId: report.tenantId,
    caseId: report.caseId,
    generatedAt: report.generatedAt,
    sourceEventCount: report.sourceEventCount,
    timelineEventCount: report.timelineEventCount,
    duplicateCount: report.duplicateCount,
    timeline: report.timeline,
  });
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function signaturePayload(report: PhantomCaseReport): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify({
    domain: SIGNATURE_DOMAIN,
    version: 1,
    tenantId: report.tenantId,
    caseId: report.caseId,
    generatedAt: report.generatedAt,
    reportDigest: report.integrity.digest,
  }));
}

/**
 * Creates a portable, integrity-checkable case report from an already-authorized
 * persisted bundle. It does not fetch data, sign the report, or certify forensics.
 */
export async function createPhantomCaseReport(input: {
  tenantId: string;
  caseId: string;
  generatedAt: string;
  bundle: PhantomCaseBundle;
}): Promise<PhantomCaseReport> {
  if (!input || typeof input !== "object" || !UUID.test(input.tenantId) || !UUID.test(input.caseId)) {
    throw new Error("A valid tenant and case UUID are required.");
  }
  if (!validTimestamp(input.generatedAt)) throw new Error("A valid timezone-aware report timestamp is required.");
  const reconstructed = buildPhantomCaseTimeline(input.bundle);
  const payload: Omit<PhantomCaseReport, "integrity"> = Object.freeze({
    schemaVersion: "ks-p-case-report/v1",
    tenantId: input.tenantId.toLowerCase(),
    caseId: input.caseId.toLowerCase(),
    generatedAt: input.generatedAt,
    sourceEventCount: reconstructed.sourceEventCount,
    timelineEventCount: reconstructed.timelineEventCount,
    duplicateCount: reconstructed.duplicateCount,
    timeline: reconstructed.timeline,
  });
  return Object.freeze({
    ...payload,
    integrity: Object.freeze({ algorithm: "SHA-256", digest: await sha256(canonicalPayload(payload)) }),
  });
}

/** Verifies report integrity only; it does not establish origin, authenticity, or trusted time. */
export async function verifyPhantomCaseReport(report: PhantomCaseReport): Promise<{
  valid: boolean;
  expectedDigest: string | null;
  actualDigest: string | null;
  errors: readonly string[];
}> {
  const errors: string[] = [];
  if (!report || typeof report !== "object" || report.schemaVersion !== "ks-p-case-report/v1") {
    return { valid: false, expectedDigest: null, actualDigest: null, errors: ["Unsupported or malformed case report."] };
  }
  if (!UUID.test(report.tenantId) || !UUID.test(report.caseId) || !validTimestamp(report.generatedAt)
    || !Array.isArray(report.timeline) || !Number.isSafeInteger(report.sourceEventCount)
    || !Number.isSafeInteger(report.timelineEventCount) || !Number.isSafeInteger(report.duplicateCount)
    || report.sourceEventCount < 0 || report.timelineEventCount < 0 || report.duplicateCount < 0
    || report.timelineEventCount !== report.timeline.length
    || report.sourceEventCount !== report.timelineEventCount + report.duplicateCount
    || !report.integrity || report.integrity.algorithm !== "SHA-256" || !SHA256.test(report.integrity.digest)) {
    return { valid: false, expectedDigest: null, actualDigest: null, errors: ["Case report fields or integrity metadata are invalid."] };
  }
  try {
    const { integrity: _integrity, ...payload } = report;
    const actualDigest = await sha256(canonicalPayload(payload));
    if (actualDigest !== report.integrity.digest) errors.push("Case report digest mismatch.");
    return { valid: errors.length === 0, expectedDigest: report.integrity.digest, actualDigest, errors };
  } catch {
    return { valid: false, expectedDigest: report.integrity.digest, actualDigest: null, errors: ["Case report could not be canonicalized."] };
  }
}

/**
 * Signs a verified case report with a non-exportable ECDSA P-256 private key.
 * The caller is responsible for key custody and independent signer identity approval.
 */
export async function signPhantomCaseReport(
  report: PhantomCaseReport,
  keyPair: CryptoKeyPair,
): Promise<SignedPhantomCaseReport> {
  if (!globalThis.crypto?.subtle || !keyPair?.privateKey || !keyPair?.publicKey
    || keyPair.privateKey.algorithm.name !== "ECDSA"
    || !("namedCurve" in keyPair.privateKey.algorithm) || keyPair.privateKey.algorithm.namedCurve !== "P-256"
    || keyPair.privateKey.extractable || !keyPair.privateKey.usages.includes("sign")
    || keyPair.publicKey.algorithm.name !== "ECDSA"
    || !("namedCurve" in keyPair.publicKey.algorithm) || keyPair.publicKey.algorithm.namedCurve !== "P-256"
    || !keyPair.publicKey.usages.includes("verify")) {
    throw new Error("A non-exportable ECDSA P-256 private key and matching public key are required.");
  }
  const integrity = await verifyPhantomCaseReport(report);
  if (!integrity.valid) throw new Error("Only a case report with valid SHA-256 integrity can be signed.");
  const challenge = new TextEncoder().encode("KSI-KS-P-REPORT-KEY-PAIR-CHECK-v1");
  const challengeSignature = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, keyPair.privateKey, challenge,
  );
  if (!await globalThis.crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" }, keyPair.publicKey, challengeSignature, challenge,
  )) throw new Error("The supplied ECDSA private and public keys do not form a matching pair.");
  const publicJwk = await globalThis.crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const keyId = await fingerprintPhantomAuthorizationPublicKey(publicJwk);
  const signature = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, keyPair.privateKey, signaturePayload(report),
  );
  const value = btoa(Array.from(new Uint8Array(signature), byte => String.fromCharCode(byte)).join(""));
  return Object.freeze({
    version: 1,
    report,
    signature: Object.freeze({ algorithm: "ECDSA-P256-SHA256", keyId, value }),
  });
}

/**
 * Verifies the report digest and detached signature against a separately trusted
 * public key. The public key embedded in an untrusted package is never trusted.
 */
export async function verifySignedPhantomCaseReport(
  value: unknown,
  trustedPublicKey: JsonWebKey,
): Promise<{
  valid: boolean;
  integrityValid: boolean;
  signatureValid: boolean;
  keyId: string | null;
  errors: readonly string[];
}> {
  const errors: string[] = [];
  try {
    if (!globalThis.crypto?.subtle || !value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Signed case report package is malformed or Web Crypto is unavailable.");
    }
    const signed = value as Record<string, unknown>;
    if (signed.version !== 1 || !signed.report || typeof signed.report !== "object"
      || Array.isArray(signed.report) || !signed.signature || typeof signed.signature !== "object"
      || Array.isArray(signed.signature)) throw new Error("Signed case report metadata is invalid.");
    const report = signed.report as PhantomCaseReport;
    const integrity = await verifyPhantomCaseReport(report);
    if (!integrity.valid) throw new Error("Case report SHA-256 integrity verification failed.");
    const signature = signed.signature as Record<string, unknown>;
    if (signature.algorithm !== "ECDSA-P256-SHA256" || typeof signature.keyId !== "string"
      || !SAFE_KEY_ID.test(signature.keyId) || typeof signature.value !== "string"
      || signature.value.length > 128 || !BASE64.test(signature.value)) {
      throw new Error("Case report signature metadata is invalid.");
    }
    const signatureBytes = Uint8Array.from(atob(signature.value), character => character.charCodeAt(0));
    if (signatureBytes.byteLength !== 64) throw new Error("Case report ECDSA signature must be 64 bytes.");
    const keyId = await fingerprintPhantomAuthorizationPublicKey(trustedPublicKey);
    if (keyId !== signature.keyId) throw new Error("Case report signer does not match the independently trusted key.");
    const key = await globalThis.crypto.subtle.importKey(
      "jwk", trustedPublicKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"],
    );
    const signatureValid = await globalThis.crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" }, key, signatureBytes, signaturePayload(report),
    );
    if (!signatureValid) throw new Error("Case report signature verification failed.");
    return { valid: true, integrityValid: true, signatureValid: true, keyId, errors: [] };
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Signed case report could not be verified.");
    return { valid: false, integrityValid: false, signatureValid: false, keyId: null, errors };
  }
}
