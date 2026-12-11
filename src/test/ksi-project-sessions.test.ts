import { describe, expect, it } from "vitest";
import { switchKsiProjectSession } from "../lib/ksi-project-sessions";
import type { KsiProjectSession } from "../lib/ksi-persistence";

const session = (text: string, draft = ""): KsiProjectSession => ({
  messages: [{ role: "user" as const, text }],
  pendingRequest: draft,
  attachments: [text + ".txt"],
  pendingSetupRequest: "",
});

describe("KSI project session isolation", () => {
  it("rejects traversal and malformed project identifiers", () => {
    expect(() => switchKsiProjectSession({}, "owner/project-a", "../private", session("A history"))).toThrow(/projeto KSI inválido/i);
    expect(() => switchKsiProjectSession({}, "owner/../private", "owner/project-b", session("A history"))).toThrow(/projeto KSI inválido/i);
  });

  it("archives the current project and restores the target project's own history", () => {
    const sessions = { "owner-b/project-b": session("B history", "B draft") };
    const result = switchKsiProjectSession(sessions, "owner-a/project-a", "owner-b/project-b", session("A history", "A draft"));
    expect(result.activeSession).toEqual(session("B history", "B draft"));
    expect(result.sessions["owner-a/project-a"]).toEqual(session("A history", "A draft"));
    expect(result.sessions).not.toHaveProperty("owner-b/project-b");
  });

  it("starts a clean session when the target project has no history", () => {
    const result = switchKsiProjectSession({}, "owner-a/project-a", "owner-c/project-c", session("A history", "A draft"));
    expect(result.activeSession).toBeNull();
    expect(Object.keys(result.sessions)).toEqual(["owner-a/project-a"]);
  });

  it("bounds archived messages, text, drafts and attachment names", () => {
    const large: KsiProjectSession = {
      messages: Array.from({ length: 20 }, (_, index) => ({ role: "user" as const, text: String(index) + "x".repeat(2_000) })),
      pendingRequest: "d".repeat(2_000),
      attachments: Array.from({ length: 20 }, (_, index) => String(index) + "a".repeat(300)),
      pendingSetupRequest: "s".repeat(2_000),
    };
    const result = switchKsiProjectSession({}, "owner-a/project-a", "owner-b/project-b", large);
    const archived = result.sessions["owner-a/project-a"];
    expect(archived.messages).toHaveLength(8);
    expect(archived.messages.every(message => message.text.length <= 1_000)).toBe(true);
    expect(archived.pendingRequest).toHaveLength(1_000);
    expect(archived.attachments).toHaveLength(10);
    expect(archived.attachments.every(name => name.length <= 200)).toBe(true);
    expect(archived.pendingSetupRequest).toHaveLength(1_000);
  });

  it("preserves a pending provider setup task only in its originating project", () => {
    const current = { ...session("KSI history"), pendingSetupRequest: "Pesquise os preços" };
    const result = switchKsiProjectSession({}, "owner-a/ksi", "owner-b/other", current);
    expect(result.sessions["owner-a/ksi"].pendingSetupRequest).toBe("Pesquise os preços");
    expect(result.activeSession).toBeNull();
  });

  it("keeps only the five most recently archived projects", () => {
    let sessions: Record<string, KsiProjectSession> = {};
    for (let index = 0; index < 7; index++) {
      const current = "owner/project-" + index;
      const next = "owner/project-" + (index + 1);
      sessions = switchKsiProjectSession(sessions, current, next, session("history-" + index)).sessions;
    }
    expect(Object.keys(sessions)).toHaveLength(5);
    expect(sessions).not.toHaveProperty("owner/project-0");
    expect(sessions).toHaveProperty("owner/project-6");
  });

  it("does not mutate the supplied history map", () => {
    const original = { "owner-b/project-b": session("B history") };
    const before = JSON.stringify(original);
    switchKsiProjectSession(original, "owner-a/project-a", "owner-b/project-b", session("A history"));
    expect(JSON.stringify(original)).toBe(before);
  });
});
