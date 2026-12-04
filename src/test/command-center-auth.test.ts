import { describe, expect, it } from "vitest";
import { getKsiAdminAccessError } from "../../supabase/functions/command-center/authorization";

const admin = { email: "admin@ksi.example", email_confirmed_at: "2026-12-04T00:00:00Z" };

describe("KSI Command Center administrator authorization", () => {
  it("fails closed when KSI_ALLOWED_EMAIL is missing", () => {
    expect(getKsiAdminAccessError(admin, "")).toMatchObject({ status: 503 });
    expect(getKsiAdminAccessError(admin, null)).toMatchObject({ status: 503 });
  });

  it("rejects an unconfirmed email", () => {
    expect(getKsiAdminAccessError({ email: admin.email }, admin.email)).toMatchObject({ status: 403 });
  });

  it("rejects a different email", () => {
    expect(getKsiAdminAccessError({ ...admin, email: "other@ksi.example" }, admin.email)).toMatchObject({ status: 403 });
  });

  it("allows only the confirmed configured administrator (case-insensitive)", () => {
    expect(getKsiAdminAccessError({ ...admin, email: " ADMIN@KSI.EXAMPLE " }, "admin@ksi.example")).toBeNull();
  });

  it("rejects absent identity", () => {
    expect(getKsiAdminAccessError(null, admin.email)).toMatchObject({ status: 403 });
  });
});
