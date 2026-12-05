import { describe, expect, it } from "vitest";
import { hasCriticalConfirmation, requiresCriticalConfirmation } from "../../supabase/functions/command-center/operation-policy";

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
});
