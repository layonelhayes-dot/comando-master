const SECRET_ASSIGNMENT = /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|token|secret|password|passwd|client[_-]?secret|authorization)\b(\s*[:=]\s*)(["']?)[^\s,"';]+\3/gi;
const BEARER_CREDENTIAL = /\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi;

/** Redacts credential-shaped values before diagnostic text is persisted or displayed. */
export function redactSecurityText(value: string): string {
  return value
    .replace(SECRET_ASSIGNMENT, (_match, key: string, separator: string) => `${key}${separator}[REDACTED]`)
    .replace(BEARER_CREDENTIAL, "Bearer [REDACTED]");
}
