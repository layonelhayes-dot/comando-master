import { describe, expect, it } from "vitest";
import { isValidKsiProjectKey } from "../lib/ksi-project-key";

describe("KSI project key validation", () => {
  it("accepts owner/repository identifiers within bounds", () => {
    expect(isValidKsiProjectKey("layonelhayes-dot/comando-master")).toBe(true);
    expect(isValidKsiProjectKey("owner/repo_2")).toBe(true);
  });
  it("rejects traversal, malformed separators, control characters and Git suffixes", () => {
    for (const value of [
      "../private", "owner/../private", "owner//repo", "owner/repo/extra",
      "owner/repo.git", "owner/repo.GIT", "owner/ repo", "owner/repo\n",
      "owner/" + "x".repeat(101),
    ]) expect(isValidKsiProjectKey(value)).toBe(false);
    expect(isValidKsiProjectKey(null)).toBe(false);
  });
});
