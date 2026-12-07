import { describe, expect, it } from "vitest";
import { isApprovedKsiMember, isKsiOwner } from "../../supabase/functions/command-center/authorization";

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

  it("grants owner access only to an approved row with role=owner and a valid user UUID", () => {
    const ownerId = "deccfef8-ad67-4fdc-a74f-7e5b13c85cc0";
    expect(isKsiOwner(ownerId, { status: "approved", role: "owner" })).toBe(true);
    expect(isKsiOwner(ownerId, { status: "approved", role: "member" })).toBe(false);
    expect(isKsiOwner(ownerId, { status: "pending", role: "owner" })).toBe(false);
    expect(isKsiOwner("not-a-uuid", { status: "approved", role: "owner" })).toBe(false);
    expect(isKsiOwner(ownerId, null)).toBe(false);
  });

  it("fails closed when the membership row is missing or malformed", () => {
    expect(isApprovedKsiMember(null)).toBe(false);
    expect(isApprovedKsiMember({})).toBe(false);
    expect(isApprovedKsiMember({ status: true })).toBe(false);
    expect(isKsiOwner(null, { status: "approved", role: "owner" })).toBe(false);
  });
});
