import { buildPhantomCaseTimeline, type PhantomCaseTimelineEvent } from "./ks-p-timeline";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[a-f0-9]{64}$/;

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

type PhantomCaseBundle = Parameters<typeof buildPhantomCaseTimeline>[0];

function validTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?(?:Z|[+-]\\d{2}:\\d{2})$/.test(value)) return false;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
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
