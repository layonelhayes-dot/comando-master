import { describe, expect, it } from "vitest";
import { hasRecentAuthentication, requiresCriticalConfirmation, hasCriticalConfirmation } from "../../supabase/functions/command-center/operation-policy";

function tokenWithAuthTime(authTime: number): string {
  const payload = btoa(JSON.stringify({ auth_time: authTime })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  return "header." + payload + ".signature";
}

describe("critical action authentication policy", () => {
  it("marks secret sync and production-impacting operations as critical", () => {
    expect(requiresCriticalConfirmation("integration-configure")).toBe(true);
    expect(requiresCriticalConfirmation("integration-configure-platform")).toBe(true);
    expect(requiresCriticalConfirmation("github-merge")).toBe(true);
    expect(requiresCriticalConfirmation("integration-list")).toBe(false);
  });

  it("requires an explicit UI confirmation flag", () => {
    expect(hasCriticalConfirmation("integration-configure", false)).toBe(false);
    expect(hasCriticalConfirmation("integration-configure", true)).toBe(true);
    expect(hasCriticalConfirmation("integration-list", false)).toBe(true);
  });

  it("accepts only a fresh auth_time claim", () => {
    expect(hasRecentAuthentication(tokenWithAuthTime(1_000), 1_120, 300)).toBe(true);
    expect(hasRecentAuthentication(tokenWithAuthTime(1_000), 1_400, 300)).toBe(false);
    expect(hasRecentAuthentication(tokenWithAuthTime(1_200), 1_000, 300)).toBe(false);
  });

  it("fails closed for malformed tokens or missing auth_time", () => {
    expect(hasRecentAuthentication("not-a-jwt", 1_000)).toBe(false);
    const payload = btoa(JSON.stringify({ sub: "user-id" })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
    expect(hasRecentAuthentication("header." + payload + ".signature", 1_000)).toBe(false);
  });
});
