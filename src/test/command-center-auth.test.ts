import { describe, expect, it } from "vitest";
import { isKsiOwner } from "../../supabase/functions/command-center/authorization";

describe("KSI owner authorization", () => {
  it("allows only a server-side owner membership", () => {
    expect(isKsiOwner({ role: "owner" })).toBe(true);
  });

  it.each(["member", "pending", "approved", "rejected", "unknown", null, undefined])(
    "denies role %s",
    role => {
      expect(isKsiOwner(role === null || role === undefined ? role : { role })).toBe(false);
    },
  );

  it("fails closed when membership is missing or malformed", () => {
    expect(isKsiOwner(null)).toBe(false);
    expect(isKsiOwner({})).toBe(false);
    expect(isKsiOwner({ role: true })).toBe(false);
  });
});
