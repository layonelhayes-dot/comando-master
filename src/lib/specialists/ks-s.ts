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
  /-----BEGIN ((?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY)-----[\s\S]*?-----END \1-----/g,
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g,
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /npm_[A-Za-z0-9]{30,}/g,
  /pypi-[A-Za-z0-9_-]{30,}/g,
  /sk_(?:live|test)_[A-Za-z0-9]{16,}/g,
  /rk_(?:live|test)_[A-Za-z0-9]{16,}/g,
  /SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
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

export function containsSensitiveSecurityPattern(value: string): boolean {
  if (typeof value !== "string" || new TextEncoder().encode(value).byteLength > 50_000) return true;
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(value)) return true;
  }
  return false;
}

export function redactSecurityText(value: string): string {
  let safe = boundedText(value, "Security text");
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    safe = safe.replace(pattern, (match, prefix: unknown) =>
      match.startsWith("-----BEGIN ") ? "[REDACTED PRIVATE KEY BLOCK]"
        : typeof prefix === "string" ? prefix + "[REDACTED]" : "[REDACTED]");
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
    if (typeof raw.id !== "string" || !raw.id.trim() || raw.id.length > 128
      || typeof raw.source !== "string" || !raw.source.trim() || raw.source.length > 128
      || typeof raw.summary !== "string"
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


export type SecuritySourceFile = Readonly<{ path: string; content: string }>;

const MAX_SCAN_FILES = 200;
const MAX_SOURCE_CHARS = 200_000;
const MAX_SCAN_BYTES = 5 * 1024 * 1024;
const MAX_SCAN_FINDINGS = 500;

const STATIC_RULES: readonly {
  id: string; severity: SecuritySeverity; pattern: RegExp; message: string;
}[] = [
  { id: "private-key-header", severity: "critical", pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i, message: "Bloco de chave privada encontrado; o conteúdo não deve ser versionado." },
  { id: "github-fine-grained-token", severity: "critical", pattern: /github_pat_[A-Za-z0-9_]{20,}/, message: "Possível token GitHub fine-grained fixo no código; valor ocultado." },
  { id: "npm-token", severity: "critical", pattern: /npm_[A-Za-z0-9]{30,}/, message: "Possível token npm fixo no código; valor ocultado." },
  { id: "pypi-token", severity: "critical", pattern: /pypi-[A-Za-z0-9_-]{30,}/, message: "Possível token PyPI fixo no código; valor ocultado." },
  { id: "stripe-secret-key", severity: "critical", pattern: /(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/, message: "Possível chave secreta Stripe fixa no código; valor ocultado." },
  { id: "sendgrid-api-key", severity: "critical", pattern: /SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/, message: "Possível chave SendGrid fixa no código; valor ocultado." },
  { id: "jwt-literal", severity: "high", pattern: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, message: "Possível token JWT literal no código; valor ocultado." },
  { id: "hardcoded-credential", severity: "critical", pattern: /(?:api[_-]?key|secret|password|access[_-]?token|private[_-]?key)\s*[:=]\s*["']?[A-Za-z0-9._~+/-]{8,}/i, message: "Possível credencial fixa no código; valor ocultado." },
  { id: "dynamic-eval", severity: "high", pattern: /\beval\s*\(/i, message: "Execução dinâmica com eval pode permitir execução de código não confiável." },
  { id: "dynamic-function", severity: "high", pattern: /\bnew\s+Function\s*\(/i, message: "Construtor Function cria código executável dinamicamente." },
  { id: "dangerous-html", severity: "medium", pattern: /dangerouslySetInnerHTML\s*[:=]/i, message: "HTML inserido diretamente exige sanitização rigorosa." },
  { id: "tls-verification-disabled", severity: "high", pattern: /rejectUnauthorized\s*[:=]\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0\b/i, message: "Verificação TLS parece estar desativada." },
  { id: "wildcard-cors", severity: "medium", pattern: /Access-Control-Allow-Origin["']?\s*[:=]\s*["']\*["']|origin\s*:\s*["']\*["']/i, message: "Política CORS com origem curinga pode ampliar a superfície de acesso." },
  { id: "rls-disabled", severity: "high", pattern: /DISABLE\s+ROW\s+LEVEL\s+SECURITY/i, message: "Comando desativa Row Level Security." },
  { id: "shell-execution", severity: "high", pattern: /\bexec(?:Sync|File|FileSync)?\s*\(|child_process(?:\.|\s)/i, message: "Uso de execução de processos requer validação de argumentos e isolamento." },
];

function isSafeSourcePath(path: unknown): path is string {
  if (typeof path !== "string" || !path.trim() || path.length > 240 || /[\x00-\x1f\x7f]/.test(path)) return false;
  return !path.startsWith("/") && !path.startsWith("\\\\") && !/^[A-Za-z]:/.test(path) && !path.includes("\\")
    && path.split("/").every((part) => part && part !== "." && part !== ".." && part.toLowerCase() !== ".git");
}

/** Runs bounded, local-only heuristic checks on source files supplied by the caller. */
export function scanSecuritySources(files: readonly SecuritySourceFile[]) {
  if (!Array.isArray(files)) throw new Error("Security source files must be an array.");
  if (files.length > MAX_SCAN_FILES) throw new Error("Security scan exceeds 200 files.");
  const seenPaths = new Set<string>();
  const findings: SecurityFinding[] = [];
  let bytesScanned = 0;

  for (const file of files) {
    if (!file || typeof file !== "object" || !isSafeSourcePath(file.path) || typeof file.content !== "string") {
      throw new Error("Security scan received an invalid file or unsafe path.");
    }
    const pathKey = file.path.normalize("NFC").toLowerCase();
    if (seenPaths.has(pathKey)) throw new Error("Security scan contains duplicate or case-colliding paths.");
    seenPaths.add(pathKey);
    if (file.content.length > MAX_SOURCE_CHARS) throw new Error("Security scan file exceeds 200,000 characters.");
    bytesScanned += new TextEncoder().encode(file.content).byteLength;
    if (bytesScanned > MAX_SCAN_BYTES) throw new Error("Security scan exceeds 5 MiB of source data.");

    const lines = file.content.split(/\r?\n/);
    for (let index = 0; index < lines.length && findings.length < MAX_SCAN_FINDINGS; index++) {
      const line = lines[index]!;
      for (const rule of STATIC_RULES) {
        if (!rule.pattern.test(line)) continue;
        findings.push({
          id: `${file.path.slice(0, 80)}:${rule.id}:${index + 1}`,
          source: `ksi-static:${rule.id}`,
          severity: rule.severity,
          message: rule.message,
          evidence: redactSecurityText(line.trim()),
        });
        if (findings.length >= MAX_SCAN_FINDINGS) break;
      }
    }
    if (findings.length >= MAX_SCAN_FINDINGS) break;
  }

  return {
    scanner: "ksi-static-heuristics",
    status: "executed" as const,
    filesScanned: seenPaths.size,
    bytesScanned,
    findings: normalizeSecurityFindings(findings),
    notice: "Varredura estática heurística local; não executa código, não acessa rede e não substitui auditoria especializada.",
  };
}
