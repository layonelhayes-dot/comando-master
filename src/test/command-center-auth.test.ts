import { describe, expect, it } from "vitest";
import { isApprovedKsiMember } from "../../supabase/functions/command-center/authorization";

describe("KSI Command Center membership authorization", () => {
  it("allows every member whose server-side membership is approved", () => {
    expect(isApprovedKsiMember({ status: "approved" })).toBe(true);
  });

  it.each(["pending", "rejected", "unknown", null, undefined])(
    "denies membership status %s",
    status => {
      expect(isApprovedKsiMember(status === null || status === undefined ? status : { status })).toBe(false);
    },
  );

  it("fails closed when the membership row is missing or malformed", () => {
    expect(isApprovedKsiMember(null)).toBe(false);
    expect(isApprovedKsiMember({})).toBe(false);
    expect(isApprovedKsiMember({ status: true })).toBe(false);
  });
});
