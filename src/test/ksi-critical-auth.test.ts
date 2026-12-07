import { describe, expect, it, vi } from "vitest";
import { reauthenticateKsiUser, type KsiReauthenticationClient } from "../lib/ksi-critical-auth";

function client(overrides: Partial<KsiReauthenticationClient> = {}): KsiReauthenticationClient {
  return {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: "ksi-user-1", email: "user@example.test" } },
      error: null,
    }),
    signInWithPassword: vi.fn().mockResolvedValue({
      data: { session: { access_token: "fresh-token" }, user: { id: "ksi-user-1" } },
      error: null,
    }),
    ...overrides,
  };
}

describe("KSI critical-operation reauthentication", () => {
  it("reauthenticates the same signed-in user and returns only the user ID", async () => {
    const auth = client();
    await expect(reauthenticateKsiUser(auth, "correct-password")).resolves.toBe("ksi-user-1");
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "user@example.test",
      password: "correct-password",
    });
  });

  it("rejects an empty password without calling sign-in", async () => {
    const auth = client();
    await expect(reauthenticateKsiUser(auth, "")).rejects.toThrow("senha KSI");
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("rejects when no signed-in email is available", async () => {
    const auth = client({
      getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
    });
    await expect(reauthenticateKsiUser(auth, "password")).rejects.toThrow("identificar a conta");
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("rejects invalid credentials with a bounded error", async () => {
    const auth = client({
      signInWithPassword: vi.fn().mockResolvedValue({
        data: { session: null, user: null },
        error: new Error("provider detail must not be echoed"),
      }),
    });
    await expect(reauthenticateKsiUser(auth, "wrong-password")).rejects.toThrow("Confira sua senha");
  });

  it("rejects a fresh session belonging to a different user", async () => {
    const auth = client({
      signInWithPassword: vi.fn().mockResolvedValue({
        data: { session: { access_token: "other-token" }, user: { id: "different-user" } },
        error: null,
      }),
    });
    await expect(reauthenticateKsiUser(auth, "password")).rejects.toThrow("não corresponde");
  });

  it("rejects responses without a new authenticated session", async () => {
    const auth = client({
      signInWithPassword: vi.fn().mockResolvedValue({
        data: { session: null, user: { id: "ksi-user-1" } },
        error: null,
      }),
    });
    await expect(reauthenticateKsiUser(auth, "password")).rejects.toThrow("não corresponde");
  });
});
