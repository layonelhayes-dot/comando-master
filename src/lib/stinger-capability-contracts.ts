export type StingerCapability =
  | "conversation"
  | "reasoning"
  | "code-generation"
  | "repository-read"
  | "repository-write"
  | "image-generation"
  | "image-analysis"
  | "web-search"
  | "browser-automation"
  | "file-processing"
  | "native-packaging"\n  | "testing"\n  | "technology-evaluation"\n  | "3d-generation"\n  | "security-audit"\n  | "asset-integrity"\n  | "operational-intelligence"\n  | "integration-governance"\n  | "financial-analysis";

export type StingerPermission =
  | "network:read"
  | "network:write"
  | "repository:read"
  | "repository:write"
  | "files:read"
  | "files:write"
  | "media:generate"
  | "browser:control"
  | "build:execute";

export type StingerToolInputSchema = {
  type: "object";
  required?: readonly string[];
  properties: Readonly<Record<string, { type: "string" | "number" | "boolean" | "array" | "object" }>>;
};

export type StingerCapabilityContract = {
  id: string;
  capability: StingerCapability;
  availability: "available" | "planned" | "unavailable";
  requiredPermissions: readonly StingerPermission[];
  inputSchemaVersion: string;
  inputSchema: StingerToolInputSchema;
  healthStatus: "healthy" | "degraded" | "unhealthy" | "unknown";
};

export type CapabilitySelectionContext = {
  capability: StingerCapability;
  grantedPermissions: readonly StingerPermission[];
  includeDegraded?: boolean;
};

export function validateStingerCapabilityContract(
  contract: StingerCapabilityContract,
): string[] {
  const errors: string[] = [];
  if (!contract.id.trim()) errors.push("Tool id is required.");
  if (!contract.inputSchemaVersion.trim()) errors.push("Input schema version is required.");
  if (contract.availability === "available" && contract.healthStatus === "unhealthy") {
    errors.push("An unhealthy tool cannot be marked available.");
  }
  if (contract.inputSchema.type !== "object") errors.push("Tool input schema must be an object.");
  const properties = contract.inputSchema.properties;
  for (const required of contract.inputSchema.required ?? []) {
    if (!(required in properties)) errors.push(`Required input "${required}" is missing from schema properties.`);
  }
  if (new Set(contract.requiredPermissions).size !== contract.requiredPermissions.length) {
    errors.push("Required permissions must not contain duplicates.");
  }
  return errors;
}

export function selectStingerToolsByCapability<T extends StingerCapabilityContract>(
  tools: readonly T[],
  context: CapabilitySelectionContext,
): T[] {
  return tools.filter((tool) => {
    if (validateStingerCapabilityContract(tool).length) return false;
    if (tool.capability !== context.capability || tool.availability !== "available") return false;
    if (tool.healthStatus !== "healthy" && !(context.includeDegraded && tool.healthStatus === "degraded")) return false;
    return tool.requiredPermissions.every((permission) => context.grantedPermissions.includes(permission));
  });
}
