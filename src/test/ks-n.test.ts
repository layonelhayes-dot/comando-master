import { describe, expect, it } from "vitest";
import { calculateRetryDelay, canInvokeIntegration, validateIntegrationEndpoint } from "../lib/specialists/ks-n";

describe("KS-N", () => {
  it("accepts secure public endpoints and rejects unsafe URLs", () => {
    expect(validateIntegrationEndpoint("https://api.example.com/v1").valid).toBe(true);
    for (const url of ["http://example.com","https://localhost","https://127.0.0.1","https://10.0.0.2","https://user:pass@example.com","file:///etc/passwd"]) expect(validateIntegrationEndpoint(url).valid).toBe(false);
  });
  it("calculates bounded exponential retry delays", () => {
    expect(calculateRetryDelay(0)).toBe(500);
    expect(calculateRetryDelay(3)).toBe(4000);
    expect(calculateRetryDelay(20)).toBe(30000);
  });
  it("requires permission and owner approval for protected integrations", () => {
    expect(canInvokeIntegration({requiredPermissions:["network:write"],requiresOwnerApproval:true},{grantedPermissions:["network:write"],ownerApproved:false})).toBe(false);
    expect(canInvokeIntegration({requiredPermissions:["network:read"],requiresOwnerApproval:false},{grantedPermissions:["network:read"],ownerApproved:false})).toBe(true);
  });
});