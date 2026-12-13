import { fingerprintPhantomAuthorizationPublicKey } from "./ks-p-authorization";
import { verifySignedPhantomCaseReport, type SignedPhantomCaseReport } from "./ks-p-report";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i;
const KEY_ID = /^[a-f0-9]{64}$/;
const UUID_SHAPE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type PhantomReportTrustedSigner = Readonly<{
  keyId: string;
  publicKey: JsonWebKey;
  status: "active" | "revoked";
  validFrom: string;
  validUntil: string;
  tenantIds: readonly string[];
  caseIds: readonly string[];
}>;

function validTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return Number.NaN;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day && Number.isFinite(Date.parse(value));
}

function uniqueUuidList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 500
    && value.every((item) => typeof item === "string" && UUID_SHAPE.test(item))
    && new Set(value.map((item) => item.toLowerCase())).size === value.length;
}

/**
 * Evaluates a signed report against a separately trusted, tenant/case-scoped signer
 * record. The record must come from an authenticated trust store, never the package.
 */
export async function evaluatePhantomReportSignerTrust(input: {
  signedReport: SignedPhantomCaseReport;
  trustedSigner: PhantomReportTrustedSigner;
  now?: number;
}): Promise<{
  trusted: boolean;
  signatureValid: boolean;
  keyId: string | null;
  errors: readonly string[];
}> {
  const errors: string[] = [];
  try {
    if (!input || typeof input !== "object" || !input.trustedSigner || typeof input.trustedSigner !== "object") {
      throw new Error("A trusted signer record is required.");
    }
    const signer = input.trustedSigner;
    const allowedKeys = new Set(["keyId", "publicKey", "status", "validFrom", "validUntil", "tenantIds", "caseIds"]);
    if (Object.keys(signer).some((key) => !allowedKeys.has(key))) throw new Error("Trusted signer record contains unknown fields.");
    if (typeof signer.keyId !== "string" || !KEY_ID.test(signer.keyId)) throw new Error("Trusted signer key ID is malformed.");
    if (signer.status !== "active" && signer.status !== "revoked") throw new Error("Trusted signer status is invalid.");
    if (!validTimestamp(signer.validFrom)) throw new Error("Trusted signer validFrom timestamp is invalid.");
    if (!validTimestamp(signer.validUntil)) throw new Error("Trusted signer validUntil timestamp is invalid.");
    if (Date.parse(signer.validUntil) <= Date.parse(signer.validFrom)) throw new Error("Trusted signer validity interval is empty or reversed.");
    if (!uniqueUuidList(signer.tenantIds)) throw new Error("Trusted signer tenant scope is invalid.");
    if (!uniqueUuidList(signer.caseIds)) throw new Error("Trusted signer case scope is invalid.");
    const report = input.signedReport?.report;
    if (!report || typeof report.tenantId !== "string" || !UUID_SHAPE.test(report.tenantId)
      || typeof report.caseId !== "string" || !UUID_SHAPE.test(report.caseId)) {
      throw new Error("Signed report scope is malformed.");
    }
    const now = input.now ?? Date.now();
    if (!Number.isSafeInteger(now) || now < 0) throw new Error("Trusted signer evaluation time is invalid.");
    const keyId = await fingerprintPhantomAuthorizationPublicKey(signer.publicKey);
    if (keyId !== signer.keyId) throw new Error("Trusted signer key fingerprint does not match its public key.");
    if (signer.status !== "active") throw new Error("Trusted signer is revoked.");
    if (now < Date.parse(signer.validFrom) || now >= Date.parse(signer.validUntil)) {
      throw new Error("Trusted signer is outside its validity period.");
    }
    if (!signer.tenantIds.some((id) => id.toLowerCase() === report.tenantId.toLowerCase())
      || !signer.caseIds.some((id) => id.toLowerCase() === report.caseId.toLowerCase())) {
      throw new Error("Trusted signer is not authorized for this tenant and case.");
    }
    const verification = await verifySignedPhantomCaseReport(input.signedReport, signer.publicKey);
    if (!verification.valid || !verification.signatureValid) {
      throw new Error(verification.errors.join(" ") || "Signed report verification failed.");
    }
    return { trusted: true, signatureValid: true, keyId, errors: [] };
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Report signer trust evaluation failed.");
    return { trusted: false, signatureValid: false, keyId: null, errors };
  }
}
