import { describe, expect, it } from "vitest";
import {
  selectStingerToolsByCapability,
  validateStingerCapabilityContract,
  type StingerCapabilityContract,
} from "../lib/stinger-capability-contracts";

const tool: StingerCapabilityContract = {
  id: "repo-reader",
  capability: "repository-read",
  availability: "available",
  requiredPermissions: ["repository:read"],
  inputSchemaVersion: "1.0.0",
  inputSchema: { type: "object", required: ["repository"], properties: { repository: { type: "string" } } },
  healthStatus: "healthy",
};

describe("STINGER capability contracts", () => {
  it("accepts a well-formed, versioned contract", () => {
    expect(validateStingerCapabilityContract(tool)).toEqual([]);
  });

  it("rejects required inputs absent from the declared schema", () => {
    expect(validateStingerCapabilityContract({
      ...tool,
      inputSchema: { type: "object", required: ["path"], properties: {} },
    })).toContain('Required input "path" is missing from schema properties.');
  });

  it("rejects unhealthy tools advertised as available", () => {
    expect(validateStingerCapabilityContract({ ...tool, healthStatus: "unhealthy" }))
      .toContain("An unhealthy tool cannot be marked available.");
  });

  it("selects only healthy tools with matching capability and granted permissions", () => {
    const denied = { ...tool, id: "repo-writer", requiredPermissions: ["repository:write" as const] };
    const degraded = { ...tool, id: "degraded", healthStatus: "degraded" as const };
    expect(selectStingerToolsByCapability([tool, denied, degraded], {
      capability: "repository-read",
      grantedPermissions: ["repository:read"],
    })).toEqual([tool]);
    expect(selectStingerToolsByCapability([degraded], {
      capability: "repository-read",
      grantedPermissions: ["repository:read"],
      includeDegraded: true,
    })).toEqual([degraded]);
  });

  it("does not select planned or schema-invalid tools", () => {
    const planned = { ...tool, id: "planned", availability: "planned" as const };
    const invalid = { ...tool, id: "invalid", inputSchemaVersion: "" };
    expect(selectStingerToolsByCapability([planned, invalid], {
      capability: "repository-read",
      grantedPermissions: ["repository:read"],
    })).toEqual([]);
  });
});
