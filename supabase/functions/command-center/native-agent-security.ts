import type { IntelligenceAgentDefinition, IntelligencePermission } from "./native-intelligence.ts";

type AgentPermissionSubject = Pick<IntelligenceAgentDefinition, "id" | "permissions">;

const KNOWN_AGENT_IDS = new Set(["ksi-programmer", "ksi-test-engineer"]);

const CREDENTIAL_PATTERNS = [
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}\b/i,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/i,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/i,
  /\bnvapi-[A-Za-z0-9_-]{20,}\b/i,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\bAWS_(?:ACCESS_KEY_ID|SECRET_ACCESS_KEY|SESSION_TOKEN)\s*[:=]\s*["']?[^\s,;]+/i,
  /\bxox[baprs]-[A-Za-z0-9-]{12,}\b/i,
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/i,
  /\bwhsec_[A-Za-z0-9_-]{16,}\b/i,
  /\bvercel_[A-Za-z0-9_-]{20,}\b/i,
  /\brnd_[A-Za-z0-9_-]{20,}\b/i,
  /\bsb_secret_[A-Za-z0-9_-]{16,}\b/i,
  /\bsbp_[A-Za-z0-9_-]{16,}\b/i,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/-]{20,}/i,
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i,
  /(?:api[_-]?key|client[_-]?secret|secret|password|authorization|access[_-]?token|refresh[_-]?token|credential|private[_-]?key)\s*[:=]\s*["']?[^\s,;]+/i,
] as const;

/** Returns false for unknown agent identities and for undeclared capabilities. */
export function hasAgentPermission(
  agent: AgentPermissionSubject | null | undefined,
  permission: IntelligencePermission,
): boolean {
  if (!agent || !KNOWN_AGENT_IDS.has(agent.id) || !Array.isArray(agent.permissions)) return false;
  return agent.permissions.includes(permission);
}

/** Capability checks fail closed and must run immediately before a tool is used. */
export function assertAgentPermission(
  agent: AgentPermissionSubject | null | undefined,
  permission: IntelligencePermission,
): void {
  if (!hasAgentPermission(agent, permission)) {
    throw new Error("O agente KSI não possui permissão para executar esta capacidade: " + permission + ".");
  }
}

/** Detects likely credentials before content is sent to models or persistent memory. */
export function containsPotentialCredential(value: unknown): boolean {
  if (typeof value !== "string" || !value) return false;
  return CREDENTIAL_PATTERNS.some(pattern => pattern.test(value));
}
