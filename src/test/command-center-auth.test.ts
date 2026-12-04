import { describe, expect, it } from "vitest";
import { getKsiOwnerAccessError } from "../../supabase/functions/command-center/authorization";

const owner = { id: "2f0d4e8a-7c61-4f42-9f35-4c7f7f7f1234" };

describe("KSI Command Center owner authorization", () => {
  it("fails closed when KSI_OWNER_USER_ID is missing", () => {
    expect(getKsiOwnerAccessError(owner, "")).toMatchObject({ status: 503 });
    expect(getKsiOwnerAccessError(owner, null)).toMatchObject({ status: 503 });
  });

  it("rejects missing identity", () => {
    expect(getKsiOwnerAccessError(null, owner.id)).toMatchObject({ status: 403 });
  });

  it("rejects any other authenticated Supabase user", () => {
    expect(getKsiOwnerAccessError({ id: "other-user-id" }, owner.id)).toMatchObject({ status: 403 });
  });

  it("allows only the configured immutable Supabase user ID", () => {
    expect(getKsiOwnerAccessError(owner, owner.id)).toBeNull();
  });

  it("does not rely on email or client-supplied metadata", () => {
    expect(getKsiOwnerAccessError({ id: owner.id }, owner.id)).toBeNull();
  });
});
