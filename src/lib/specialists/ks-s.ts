export type SecuritySeverity = "critical" | "high" | "medium" | "low" | "info";
export type SecurityFinding = Readonly<{
  id: string; source: string; severity: SecuritySeverity; message: string; evidence?: string;
}>;
export type SecurityEvidence = Readonly<{
  id: string; source: string; status: "inspected" | "executed" | "not-run"; summary: string;
}>;

const MAX_ITEMS = 500;
const MAX_TEXT = 4_000;
const SEVERITIES = new Set<SecuritySeverity>(["critical", "high", "medium", "low", "info"]);
const SECRET_PATTERNS: readonly RegExp[] = [
  /gh[pousr]_[A-Za-z0-9]{12,}/g,
  /glpat-[A-Za-z0-9_-]{12,}/g,
  /nvapi-[A-Za-z0-9_-]{12,}/g,
  /sk-[A-Za-z0-9_-]{12,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /xox[baprs]-[A-Za-z0-9-]{10,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /Bearer\s+[A-Za-z0-9._~+/-]{12,}/gi,
  /((?:api[_-]?key|secret|token|password|authorization|credential)\s*[:=]\s*)[^\s,;]+/gi,
];

function boundedText(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(`${label} must be text.`);
  return value.slice(0, MAX_TEXT);
}

export function redactSecurityText(value: string): string {
  let safe = boundedText(value, "Security text");
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    safe = safe.replace(pattern, (match, prefix: unknown) =>
      typeof prefix === "string" ? prefix + "[REDACTED]" : "[REDACTED]");
  }
  return safe;
}

export function normalizeSecurityFindings(items: readonly SecurityFinding[]) {
  if (!Array.isArray(items)) throw new Error("Security findings must be an array.");
  if (items.length > MAX_ITEMS) throw new Error("Security findings exceed 500 entries.");
  const seen = new Set<string>();
  const result: { id: string; source: string; severity: SecuritySeverity; message: string; evidence?: string }[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const id = typeof raw.id === "string" ? raw.id.trim().slice(0, 128) : "";
    const source = typeof raw.source === "string" ? raw.source.trim().slice(0, 128) : "";
    const severity = raw.severity;
    if (!id || !source || !SEVERITIES.has(severity)) continue;
    const message = redactSecurityText(raw.message);
    if (!message.trim()) continue;
    const evidence = raw.evidence === undefined ? undefined : redactSecurityText(raw.evidence);
    const key = [source, severity, message].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ id, source, severity, message, ...(evidence ? { evidence } : {}) });
  }
  return result;
}

export function inspectSecurityEvidence(items: readonly SecurityEvidence[]) {
  if (!Array.isArray(items)) throw new Error("Security evidence must be an array.");
  if (items.length > MAX_ITEMS) throw new Error("Security evidence exceeds 500 entries.");
  const safe = items.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    if (typeof raw.id !== "string" || !raw.id.trim()
      || typeof raw.source !== "string" || !raw.source.trim()
      || !["inspected", "executed", "not-run"].includes(raw.status)) return [];
    return [{
      id: raw.id.trim().slice(0, 128),
      source: raw.source.trim().slice(0, 128),
      status: raw.status,
      summary: redactSecurityText(raw.summary),
    }];
  });
  return { items: safe, scannersExecuted: safe.filter((item) => item.status === "executed").length };
}

export function buildSecurityReport(
  evidence: ReturnType<typeof inspectSecurityEvidence>,
  findings: readonly SecurityFinding[] = [],
) {
  const normalized = normalizeSecurityFindings(findings);
  return {
    status: evidence.scannersExecuted > 0 ? "evidence-collected" : "partial",
    evidenceCount: evidence.items.length,
    scannersExecuted: evidence.scannersExecuted,
    findings: normalized,
    criticalCount: normalized.filter((item) => item.severity === "critical").length,
    highCount: normalized.filter((item) => item.severity === "high").length,
    notice: "Relatório limitado às evidências fornecidas; não afirma que scanners não executados foram executados.",
  };
}
