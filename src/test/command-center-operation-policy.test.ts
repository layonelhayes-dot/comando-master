import { describe, expect, it } from "vitest";
import { hasCriticalConfirmation, hasRecentAuthentication, requiresCriticalConfirmation } from "../../supabase/functions/command-center/operation-policy";

describe("STINGER critical operation policy", () => {
  it("requires explicit confirmation before creating a GitHub repository", () => {
    expect(requiresCriticalConfirmation("github-create-repository")).toBe(true);
    expect(hasCriticalConfirmation("github-create-repository", false)).toBe(false);
    expect(hasCriticalConfirmation("github-create-repository", true)).toBe(true);
  });

  it("keeps read-only repository discovery available without critical confirmation", () => {
    expect(requiresCriticalConfirmation("github-repositories")).toBe(false);
    expect(hasCriticalConfirmation("github-repositories", false)).toBe(true);
  });

  it("requires explicit confirmation for GitHub Actions workflow dispatch", () => {
    expect(requiresCriticalConfirmation("github-dispatch")).toBe(true);
    expect(hasCriticalConfirmation("github-dispatch", false)).toBe(false);
    expect(hasCriticalConfirmation("github-dispatch", true)).toBe(true);
  });

  it("accepts only a recent, valid auth_time claim for critical operations", () => {
    const token = (authTime: number) => {
      const payload = btoa(JSON.stringify({ auth_time: authTime }))
        .replace(/=/g, "")
        .replace(/\\+/g, "-")
        .replace(/\\//g, "_");
      return "header." + payload + ".signature";
    };

    expect(hasRecentAuthentication(token(900), 1000, 300)).toBe(true);
    expect(hasRecentAuthentication(token(600), 1000, 300)).toBe(false);
    expect(hasRecentAuthentication(token(1031), 1000, 300)).toBe(false);
    expect(hasRecentAuthentication("invalid", 1000, 300)).toBe(false);
  });
});
