export type StingerGeneratedFile = { path: string; content: string; bytes: number };
export type StingerGeneratedFilePolicy = { existingPaths: Iterable<string>; suppliedPaths: Iterable<string>; allowedExistingRoots?: readonly string[]; allowNewSourceFiles?: boolean };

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
  /re_[A-Za-z0-9_-]{20,}/,
  /(?:sb_secret_|sbp_)[A-Za-z0-9_-]{16,}/,
  /(?:OPENAI_API_KEY|GEMINI_API_KEY|GOOGLE_AI_API_KEY|GITHUB_TOKEN|GITHUB_PAT|TAVILY_API_KEY|VERCEL_TOKEN|RENDER_API_KEY|SUPABASE_SECRET_KEY|SERVICE_ROLE_KEY)\\s*[:=]\\s*["']?[A-Za-z0-9._-]{20,}/i,
  /authorization\\s*[:=]\\s*["']?Bearer\\s+[A-Za-z0-9._~+\\/-]{20,}/i,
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
  const safeSegments = path.split("/");
  const safePath = Boolean(path) && path.length <= 500 && !path.startsWith("/") && !path.includes("\\") && !path.includes("//") &&
    safeSegments.every(segment => Boolean(segment) && segment !== "." && segment !== ".." && !FORBIDDEN_PATH_SEGMENT.test(segment));
  const allowedExistingRoot = allowedRoots.some(root => path.startsWith(root));
  const isSelectedExistingFile = existing.has(path) && supplied.has(path) && allowedExistingRoot;
  const isAllowedNewSourceFile = !existing.has(path) && policy.allowNewSourceFiles === true && path.startsWith("src/");
  const safeTarget = isSelectedExistingFile || isAllowedNewSourceFile;
  const safeName = safeSegments.every(segment => !FORBIDDEN_FILE_NAME.test(segment));
  if (!safePath || !safeTarget || !safeName || !ALLOWED_SOURCE_EXTENSION.test(path) || typeof content !== "string" || !content.trim() || content.length > 100000 || content.includes("\0")) {
    throw new Error("Arquivo gerado não permitido: " + (path || "(vazio)"));
  }
  const bytes = new TextEncoder().encode(content).byteLength;
  if (bytes > 100000) throw new Error("Arquivo gerado não permitido: " + path);
  if (SECRET_PATTERNS.some(pattern => pattern.test(content))) throw new Error("Conteúdo com aparência de credencial ou chave privada bloqueado: " + path);
  return { path, content, bytes };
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
