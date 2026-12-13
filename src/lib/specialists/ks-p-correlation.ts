export type PhantomDetectionSeverity = "critical" | "high" | "medium" | "low" | "informational";
export type PhantomDetectionSignal = Readonly<{
  id: string;
  assetId: string;
  ruleId: string;
  ruleVersion: string;
  severity: PhantomDetectionSeverity;
  confidence: number;
  detectedAt: string;
  signalDigest: string;
}>;

export type PhantomCorrelatedIncident = Readonly<{
  id: string;
  assetId: string;
  firstSeenAt: string;
  lastSeenAt: string;
  eventCount: number;
  ruleIds: readonly string[];
  severities: readonly PhantomDetectionSeverity[];
  confidence: number;
  score: number;
  priority: "critical" | "high" | "medium" | "low";
  timeline: readonly PhantomDetectionSignal[];
  recommendedAction: string;
  causalRelationshipConfirmed: false;
}>;

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const SEVERITIES = new Set<PhantomDetectionSeverity>(["critical", "high", "medium", "low", "informational"]);
const SEVERITY_SCORE: Record<PhantomDetectionSeverity, number> = {
  critical: 100, high: 80, medium: 55, low: 30, informational: 10,
};

function parseTimestamp(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return Number.NaN;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return Number.NaN;
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return Number.NaN;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : Number.NaN;
}

function validateSignal(value: unknown): value is PhantomDetectionSignal {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const event = value as Record<string, unknown>;
  return typeof event.id === "string" && SAFE_ID.test(event.id)
    && typeof event.assetId === "string" && SAFE_ID.test(event.assetId)
    && typeof event.ruleId === "string" && SAFE_ID.test(event.ruleId)
    && typeof event.ruleVersion === "string" && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/.test(event.ruleVersion)
    && typeof event.severity === "string" && SEVERITIES.has(event.severity as PhantomDetectionSeverity)
    && typeof event.confidence === "number" && Number.isFinite(event.confidence) && event.confidence >= 0 && event.confidence <= 1
    && typeof event.detectedAt === "string" && Number.isFinite(parseTimestamp(event.detectedAt))
    && typeof event.signalDigest === "string" && SHA256.test(event.signalDigest);
}

/**
 * Correlates persisted Sentinel/Phantom detections into reviewable asset timelines.
 * This is a triage heuristic: it does not prove causality, query live systems or trigger response.
 */
export function correlatePhantomDetections(input: {
  events: readonly PhantomDetectionSignal[];
  windowMs?: number;
}): {
  sourceEventCount: number;
  uniqueEventCount: number;
  duplicateCount: number;
  incidentCount: number;
  incidents: readonly PhantomCorrelatedIncident[];
} {
  if (!input || !Array.isArray(input.events) || input.events.length > 2_000
    || input.events.some((event) => !validateSignal(event))) {
    throw new Error("Correlation requires at most 2,000 valid, normalized detection events.");
  }
  const windowMs = input.windowMs ?? 5 * 60 * 1000;
  if (!Number.isInteger(windowMs) || windowMs < 1_000 || windowMs > 60 * 60 * 1000) {
    throw new Error("Correlation window must be between 1 second and 1 hour.");
  }

  const sorted = [...input.events].sort((a, b) => parseTimestamp(a.detectedAt) - parseTimestamp(b.detectedAt)
    || a.id.localeCompare(b.id));
  const seenIds = new Set<string>();
  const seenSignals = new Set<string>();
  const unique: PhantomDetectionSignal[] = [];
  let duplicateCount = 0;
  for (const event of sorted) {
    const signalKey = `${event.assetId}| ${event.ruleId}| ${event.ruleVersion}| ${event.signalDigest}`;
    if (seenIds.has(event.id) || seenSignals.has(signalKey)) {
      duplicateCount += 1;
      continue;
    }
    seenIds.add(event.id);
    seenSignals.add(signalKey);
    unique.push(event);
  }

  const byAsset = new Map<string, PhantomDetectionSignal[]>();
  for (const event of unique) {
    const list = byAsset.get(event.assetId) ?? [];
    list.push(event);
    byAsset.set(event.assetId, list);
  }

  const incidents: PhantomCorrelatedIncident[] = [];
  for (const [assetId, assetEvents] of byAsset) {
    let cluster: PhantomDetectionSignal[] = [];
    const flush = () => {
      if (cluster.length === 0) return;
      const first = cluster[0];
      const last = cluster[cluster.length - 1];
      if (!first || !last) return;
      const firstSeenAt = first.detectedAt;
      const lastSeenAt = last.detectedAt;
      const maxSeverity = Math.max(...cluster.map((event) => SEVERITY_SCORE[event.severity]));
      const score = Math.min(100, maxSeverity + Math.min(15, (cluster.length - 1) * 5));
      const priority = score >= 95 ? "critical" : score >= 80 ? "high" : score >= 50 ? "medium" : "low";
      const confidence = Number(Math.max(...cluster.map((event) => event.confidence)).toFixed(4));
      const ruleIds = [...new Set(cluster.map((event) => event.ruleId))].sort();
      const incidentIndex = incidents.length + 1;
      incidents.push(Object.freeze({
        id: `phantom-incident-${incidentIndex}-${assetId}`,
        assetId,
        firstSeenAt,
        lastSeenAt,
        eventCount: cluster.length,
        ruleIds: Object.freeze(ruleIds),
        severities: Object.freeze([...new Set(cluster.map((event) => event.severity))]),
        confidence,
        score,
        priority,
        timeline: Object.freeze([...cluster]),
        recommendedAction: priority === "critical" || priority === "high"
          ? "Priorizar revisão humana, validar evidências e preparar resposta autorizada."
          : priority === "medium"
            ? "Investigar a sequência e confirmar se os sinais compartilham a mesma causa."
            : "Registrar e acompanhar os sinais no ciclo normal de triagem.",
        causalRelationshipConfirmed: false as const,
      }));
      cluster = [];
    };

    for (const event of assetEvents) {
      if (cluster.length === 0) { cluster.push(event); continue; }
      const clusterStart = parseTimestamp(cluster[0]!.detectedAt);
      if (parseTimestamp(event.detectedAt) - clusterStart <= windowMs) cluster.push(event);
      else { flush(); cluster.push(event); }
    }
    flush();
  }

  incidents.sort((a, b) => parseTimestamp(a.firstSeenAt) - parseTimestamp(b.firstSeenAt)
    || a.assetId.localeCompare(b.assetId));
  return Object.freeze({
    sourceEventCount: input.events.length,
    uniqueEventCount: unique.length,
    duplicateCount,
    incidentCount: incidents.length,
    incidents: Object.freeze(incidents),
  });
}
