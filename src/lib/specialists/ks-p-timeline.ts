type TimestampKind = "recorded" | "observed" | "detected" | "created" | "decided" | "issued";
type TimelineSource = "authorization" | "evidence" | "detection" | "response-approval" | "lab-run";

export type PhantomCaseTimelineEvent = Readonly<{
  id: string;
  source: TimelineSource;
  eventType: string;
  timestamp: string;
  timestampKind: TimestampKind;
  summary: string;
  actorId: string | null;
  assetId: string | null;
  severity: "critical" | "high" | "medium" | "low" | "informational" | null;
  evidenceRef: string | null;
}>;

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;

function validTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return Number.NaN;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day && Number.isFinite(Date.parse(value));
}

function safeText(value: unknown, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error("Malformed case timeline field.");
  return value.trim();
}

function safeId(value: unknown, optional = false): string | null {
  if (optional && (value === null || value === undefined)) return null;
  if (typeof value !== "string" || !SAFE_ID.test(value)) throw new Error("Malformed case timeline identifier.");
  return value;
}

/**
 * Reconstructs a chronological, source-labelled case timeline from a persisted KS-P case bundle.
 * It preserves timestamp provenance and never invents missing events or causal links.
 */
export function buildPhantomCaseTimeline(input: {
  authorizations?: readonly Record<string, unknown>[];
  evidenceEvents?: readonly Record<string, unknown>[];
  detectionEvents?: readonly Record<string, unknown>[];
  responseApprovals?: readonly Record<string, unknown>[];
  labRunEvents?: readonly Record<string, unknown>[];
}): {
  sourceEventCount: number;
  timelineEventCount: number;
  duplicateCount: number;
  timeline: readonly PhantomCaseTimelineEvent[];
} {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("A case bundle is required.");
  const groups = [
    ["authorizations", input.authorizations ?? []],
    ["evidenceEvents", input.evidenceEvents ?? []],
    ["detectionEvents", input.detectionEvents ?? []],
    ["responseApprovals", input.responseApprovals ?? []],
    ["labRunEvents", input.labRunEvents ?? []],
  ] as const;
  if (groups.some(([, rows]) => !Array.isArray(rows) || rows.length > 2_000)
    || groups.reduce((sum, [, rows]) => sum + rows.length, 0) > 2_000) {
    throw new Error("Case timeline accepts at most 2,000 source records.");
  }

  const timeline: PhantomCaseTimelineEvent[] = [];
  const seen = new Set<string>();
  let sourceEventCount = 0;
  let duplicateCount = 0;
  const push = (event: PhantomCaseTimelineEvent) => {
    sourceEventCount += 1;
    const key = `${event.source}|${event.id}`;
    if (seen.has(key)) { duplicateCount += 1; return; }
    seen.add(key);
    timeline.push(Object.freeze(event));
  };

  for (const row of input.authorizations ?? []) {
    const id = safeId(row.id)!;
    const verification = safeText(row.verificationStatus, 32);
    if (!["pending", "verified", "rejected", "revoked"].includes(verification)) throw new Error("Authorization timeline has an unsupported verification status.");
    const issuedAt = row.issuedAt;
    if (!validTimestamp(issuedAt)) throw new Error("Authorization timeline has an invalid issuedAt timestamp.");
    push({
      id, source: "authorization", eventType: verification === "verified" ? "authorization-verified" : "authorization-registered",
      timestamp: issuedAt, timestampKind: "issued",
      summary: `Autorização ${safeText(row.authorizationId, 128)} registrada; status ${verification}.`,
      actorId: null, assetId: null, severity: null, evidenceRef: null,
    });
    if (row.revokedAt !== null && row.revokedAt !== undefined) {
      if (!validTimestamp(row.revokedAt)) throw new Error("Authorization timeline has an invalid revokedAt timestamp.");
      push({
        id: `${id}-revoked`, source: "authorization", eventType: "authorization-revoked",
        timestamp: row.revokedAt, timestampKind: "recorded",
        summary: "Autorização revogada.", actorId: null, assetId: null, severity: null, evidenceRef: null,
      });
    }
  }

  for (const row of input.evidenceEvents ?? []) {
    const id = safeId(row.eventId)!;
    if (!validTimestamp(row.recordedAt)) throw new Error("Evidence timeline has an invalid recordedAt timestamp.");
    const action = safeText(row.action, 32);
    const evidenceRef = safeText(row.evidenceRef, 240);
    if (!/^(?:evidence|vault):\/\/[A-Za-z0-9._:/-]{3,240}$/.test(evidenceRef)
      || typeof row.evidenceSha256 !== "string" || !/^[a-f0-9]{64}$/.test(row.evidenceSha256)) throw new Error("Evidence timeline has invalid reference or digest.");
    push({
      id, source: "evidence", eventType: `evidence-${action}`,
      timestamp: row.recordedAt, timestampKind: "recorded",
      summary: `Evidência ${action}; SHA-256 ${safeText(row.evidenceSha256, 64).slice(0, 12)}…`,
      actorId: safeId(row.actorId, true), assetId: null, severity: null, evidenceRef,
    });
  }

  for (const row of input.detectionEvents ?? []) {
    const id = safeId(row.id)!;
    if (!validTimestamp(row.detectedAt)) throw new Error("Detection timeline has an invalid detectedAt timestamp.");
    const severity = safeText(row.severity, 24) as PhantomCaseTimelineEvent["severity"];
    if (!["critical", "high", "medium", "low", "informational"].includes(severity || "")) throw new Error("Detection timeline has an unsupported severity.");
    push({
      id, source: "detection", eventType: "detection-observed",
      timestamp: row.detectedAt, timestampKind: "detected",
      summary: `Detecção ${safeText(row.ruleId, 128)} (${safeText(row.ruleVersion, 64)}).`,
      actorId: safeId(row.createdBy, true), assetId: safeId(row.assetId)!, severity, evidenceRef: null,
    });
  }

  for (const row of input.responseApprovals ?? []) {
    const id = safeId(row.id)!;
    if (!validTimestamp(row.createdAt)) throw new Error("Approval timeline has an invalid createdAt timestamp.");
    const decision = safeText(row.decision, 24);
    if (!["pending", "approved", "rejected", "expired", "consumed"].includes(decision)) throw new Error("Approval timeline has an unsupported decision.");
    if (row.decidedAt !== null && row.decidedAt !== undefined && !validTimestamp(row.decidedAt)) throw new Error("Approval timeline has an invalid decidedAt timestamp.");
    push({
      id, source: "response-approval", eventType: `response-approval-${decision}`,
      timestamp: row.decidedAt ? row.decidedAt as string : row.createdAt,
      timestampKind: row.decidedAt ? "decided" : "created",
      summary: `Aprovação de resposta: ${decision}.`,
      actorId: safeId(row.decidedBy, true), assetId: null, severity: null, evidenceRef: null,
    });
  }

  for (const row of input.labRunEvents ?? []) {
    const id = safeId(row.id)!;
    if (!validTimestamp(row.createdAt)) throw new Error("Lab timeline has an invalid createdAt timestamp.");
    const eventType = safeText(row.eventType, 40);
    push({
      id, source: "lab-run", eventType: `lab-run-${eventType}`,
      timestamp: row.createdAt, timestampKind: "created",
      summary: `Cyber Range: ${eventType} (${safeText(row.toStatus, 32)}).`,
      actorId: safeId(row.actorId, true), assetId: null, severity: null, evidenceRef: null,
    });
  }

  timeline.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)
    || a.source.localeCompare(b.source) || a.id.localeCompare(b.id));
  return Object.freeze({
    sourceEventCount,
    timelineEventCount: timeline.length,
    duplicateCount,
    timeline: Object.freeze(timeline),
  });
}
