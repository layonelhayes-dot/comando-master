export type SpecialistId = "ks-c" | "ks-bt" | "ks-t" | "ks-3d" | "ks-s" | "ks-v" | "ks-i" | "ks-n" | "ks-ts" | "ks-db" | "ks-f" | "ks-p";
export type SpecialistPermission = "project:read" | "project:write" | "tests:run" | "network:read" | "network:write" | "assets:write" | "security:inspect" | "security:authorize" | "security:lab-plan" | "finance:read" | "finance:write" | "database:read" | "database:write" | "repository:read" | "repository:write";
export type SpecialistDescriptor = Readonly<{
  id: SpecialistId; name: string; description: string; version: "1.0.0";
  status: "core-implemented" | "implemented" | "planned" | "development-only"; cost: "free";
  approvalPolicy: "none" | "test-execution" | "external-integration-only" | "external-or-overwrite" | "security-remediation" | "security-authorization" | "restore-or-delete" | "connection-or-write" | "financial-sensitive-actions" | "database-write" | "repository-write";
  permissions: readonly SpecialistPermission[]; capabilities: readonly string[];
}>;
export type SpecialistResult<T> = Readonly<{ ok: boolean; data?: T; errors: readonly string[]; evidence?: readonly string[] }>;
export function validateSpecialistDescriptor(item: SpecialistDescriptor): string[] {
  const errors: string[] = [];
  if (!item.id || !item.name.trim() || !item.description.trim()) errors.push("Specialist identity and description are required.");
  if (item.cost !== "free") errors.push("Specialist core operations must remain free.");
  if (!item.approvalPolicy) errors.push("An explicit approval policy is required.");
  if (new Set(item.permissions).size !== item.permissions.length) errors.push("Specialist permissions must be unique.");
  if (item.capabilities.length === 0) errors.push("At least one capability is required.");
  return errors;
}
