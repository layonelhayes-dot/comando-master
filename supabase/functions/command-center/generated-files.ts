import { auditSecurityFiles, hasBlockingSecurityFindings } from "./security-guard.ts";
export type StingerGeneratedFile = { path: string; content: string; bytes: number };
export type StingerGeneratedFilePolicy = { existingPaths: Iterable<string>; suppliedPaths: Iterable<string>; allowedExistingRoots?: readonly string[]; allowedExistingPaths?: readonly string[]; allowedNewRoots?: readonly string[]; allowNewSourceFiles?: boolean };

const ALLOWED_SOURCE_EXTENSION = /\.(tsx?|jsx?|mjs|cjs|json|css|scss|html|sql|md|ya?ml|toml|java|kt|swift|py|go|rs|sh)$/i;
const FORBIDDEN_PATH_SEGMENT = /^(?:\.env(?:\..*)?|node_modules|dist|build|coverage|\.git|vendor|target)$/i;
const FORBIDDEN_FILE_NAME = /^(?:package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lock)$/i;
const SECRET_PATTERNS = [
  /sk-(?:(?:proj|svcacct)-)?[A-Za-z0-9_-]{20,}/,
  /AIza[0-9A-Za-z_-]{30,}/,
  /(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/,
  /tvly-[A-Za-z0-9_-]{20,}/,
  /vercel_[A-Za-z0-9_-]{20,}/,
  /rnd_[A-Za-z0-9_-]{20,}/,
  /BROWSERLESS_API_KEY\s*[:=]\s*[A-Za-z0-9_-]{20,}/i,
  /re_[A-Za-z0-9_-]{20,}/,
  /(?:sb_secret_|sbp_)[A-Za-z0-9_-]{16,}/,
  /["']?(?:OPENAI_API_KEY|GEMINI_API_KEY|GOOGLE_AI_API_KEY|GITHUB_TOKEN|GITHUB_PAT|COMMAND_CENTER_GITHUB_TOKEN|TAVILY_API_KEY|VERCEL_TOKEN|RENDER_API_KEY|RESEND_API_KEY|SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_ACCESS_TOKEN|SERVICE_ROLE_KEY|KSI_INTEGRATION_ENCRYPTION_KEY)["']?\s*[:=]\s*["']?[A-Za-z0-9._-]{20,}/i,
  /authorization\s*[:=]\s*["']?Bearer\s+[A-Za-z0-9._~+/-]{20,}/i,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

/** Validates a single model-generated file before it can become a Git blob. */
export function validateStingerGeneratedFile(input: unknown, policy: StingerGeneratedFilePolicy): StingerGeneratedFile {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Arquivo gerado não permitido: formato inválido.");
  const file = input as Record<string, unknown>;
  const path = typeof file.path === "string" ? file.path : "";
  const content = file.content;
  const existing = new Set(policy.existingPaths);
  const supplied = new Set(policy.suppliedPaths);
  const allowedRoots = policy.allowedExistingRoots ?? ["src/", "supabase/functions/"];
  const allowedExistingPaths = new Set(policy.allowedExistingPaths ?? []);
  const allowedNewRoots = policy.allowedNewRoots ?? [];
  const safeSegments = path.split("/");
  const safePath = Boolean(path) && path.length <= 500 && !path.startsWith("/") && !path.includes("\\") && !path.includes("//") &&
    safeSegments.every(segment => Boolean(segment) && segment !== "." && segment !== ".." && !FORBIDDEN_PATH_SEGMENT.test(segment));
  const allowedExistingRoot = allowedRoots.some(root => path.startsWith(root));
  const isSelectedExistingFile = existing.has(path) && supplied.has(path) && (allowedExistingRoot || allowedExistingPaths.has(path));
  const isAllowedNewSourceFile = !existing.has(path) && policy.allowNewSourceFiles === true && path.startsWith("src/");
  const isAllowedNewRootFile = !existing.has(path) && allowedNewRoots.some(root => path.startsWith(root));
  const isValidNewMigration = !existing.has(path) && path.startsWith("supabase/migrations/") && /^supabase\/migrations\/\d{12,14}_[a-z0-9_]+\.sql$/i.test(path);
  const safeTarget = isSelectedExistingFile || isAllowedNewSourceFile || isAllowedNewRootFile || isValidNewMigration;
  const safeName = safeSegments.every(segment => !FORBIDDEN_FILE_NAME.test(segment));
  if (!safePath || !safeTarget || !safeName || !ALLOWED_SOURCE_EXTENSION.test(path) || typeof content !== "string" || !content.trim() || content.length > 100000 || content.includes("\0")) {
    throw new Error("Arquivo gerado não permitido: " + (path || "(vazio)"));
  }
  const bytes = new TextEncoder().encode(content).byteLength;
  if (bytes > 100000) throw new Error("Arquivo gerado não permitido: " + path);
  if (SECRET_PATTERNS.some(pattern => pattern.test(content))) throw new Error("Conteúdo com aparência de credencial ou chave privada bloqueado: " + path);
  const securityFindings = auditSecurityFiles([{ path, content }]);
  if (hasBlockingSecurityFindings(securityFindings)) {
    throw new Error("KSI Security Guard bloqueou arquivo com achado de segurança crítico ou alto: " + path + ". Os valores foram redigidos e não serão enviados ao GitHub.");
  }
  return { path, content, bytes };
}
/** Prevents automated repairs from silently deleting or weakening existing tests. */
export function validateStingerTestPreservation(path: string, original: string, updated: string): void {
  const isPython = /\.py$/i.test(path);
  const extractNames = (source: string): string[] => {
    if (isPython) return [...source.matchAll(/^\s*(?:async\s+)?def\s+(test_[A-Za-z0-9_]+)\s*\(/gm)].map(match => match[1]);
    return [...source.matchAll(/\b(?:it|test)(?:\.(?:skip|only|todo))?\s*\(\s*(["'`])([^"'`]+)\1/g)].map(match => match[2]);
  };
  const beforeNames = extractNames(original);
  const afterNames = extractNames(updated);
  const remaining = new Map<string, number>();
  for (const name of afterNames) remaining.set(name, (remaining.get(name) ?? 0) + 1);
  for (const name of beforeNames) {
    const count = remaining.get(name) ?? 0;
    if (count === 0) throw new Error("Correção bloqueada: o STINGER não pode remover ou renomear teste existente em " + path + ".");
    remaining.set(name, count - 1);
  }
  const countAssertions = (source: string) => {
    const calls = source.match(/\b(?:expect|assert(?:Equals|NotEquals|Throws|Rejects|ObjectMatch|Match)?|assert[A-Z][A-Za-z]+)\s*\(/g) ?? [];
    const pythonAssertions = isPython ? (source.match(/^\s*assert\s+/gm) ?? []) : [];
    return calls.length + pythonAssertions.length;
  };
  if (countAssertions(updated) < countAssertions(original)) {
    throw new Error("Correção bloqueada: o STINGER não pode reduzir as asserções existentes em " + path + ".");
  }
  const skipped = (source: string) => (source.match(/\b(?:it|test)\.(?:skip|only|todo)\s*\(/g) ?? []).length;
  if (skipped(updated) > skipped(original)) {
    throw new Error("Correção bloqueada: o STINGER não pode marcar testes como ignorados em " + path + ".");
  }
}
/** Validates a complete generated change set, including duplicate and aggregate limits. */
export function validateStingerGeneratedFiles(
  input: unknown,
  policy: StingerGeneratedFilePolicy,
  limits: { maxFiles?: number; maxBytes?: number } = {},
): StingerGeneratedFile[] {
  const maxFiles = limits.maxFiles ?? 8;
  const maxBytes = limits.maxBytes ?? 300_000;
  if (!Array.isArray(input) || input.length === 0) throw new Error("Nenhum arquivo válido foi gerado.");
  if (input.length > maxFiles) throw new Error("Limite de " + maxFiles + " arquivos por execução excedido.");
  const seen = new Set<string>();
  let totalBytes = 0;
  return input.map(item => {
    const file = validateStingerGeneratedFile(item, policy);
    if (seen.has(file.path)) throw new Error("Arquivo duplicado na proposta do STINGER: " + file.path);
    seen.add(file.path);
    totalBytes += file.bytes;
    if (totalBytes > maxBytes) throw new Error("Limite total de " + Math.round(maxBytes / 1000) + " KB por execução excedido.");
    return file;
  });
}
