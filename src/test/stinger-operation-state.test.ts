import { describe, expect, it } from "vitest";
import {
  createStingerOperation,
  transitionStingerOperation,
} from "../lib/stinger-operation-state";

describe("STINGER operation lifecycle", () => {
  it("creates a stable operation identity and accepted state", () => {
    expect(createStingerOperation({ id: "op-1", kind: "repository-analysis", now: "2026-12-09T10:00:00.000Z" })).toEqual({
      id: "op-1",
      kind: "repository-analysis",
      stage: "accepted",
      status: "running",
      startedAt: "2026-12-09T10:00:00.000Z",
      updatedAt: "2026-12-09T10:00:00.000Z",
      error: null,
    });
  });

  it("preserves operation identity and start time across stages", () => {
    const initial = createStingerOperation({ id: "op-2", kind: "build", now: "2026-12-09T10:00:00.000Z" });
    const executing = transitionStingerOperation(initial, "executing", "2026-12-09T10:00:30.000Z");
    const next = transitionStingerOperation(executing, "validating", "2026-12-09T10:01:00.000Z");
    expect(next).toMatchObject({
      id: "op-2",
      kind: "build",
      stage: "validating",
      status: "running",
      startedAt: "2026-12-09T10:00:00.000Z",
      updatedAt: "2026-12-09T10:01:00.000Z",
    });
  });

  it("marks completed, failed and cancelled operations as terminal", () => {
    const initial = createStingerOperation({ id: "op-3", kind: "chat", now: "2026-12-09T10:00:00.000Z" });
    const executing = transitionStingerOperation(initial, "executing", "2026-12-09T10:00:30.000Z");
    const validating = transitionStingerOperation(executing, "validating", "2026-12-09T10:00:45.000Z");
    expect(transitionStingerOperation(validating, "completed", "2026-12-09T10:01:00.000Z").status).toBe("succeeded");
    expect(transitionStingerOperation(initial, "failed", "2026-12-09T10:01:00.000Z", "provider timeout")).toMatchObject({
      status: "failed",
      error: "provider timeout",
    });
    expect(transitionStingerOperation(initial, "cancelled", "2026-12-09T10:01:00.000Z").status).toBe("cancelled");
  });

  it("rejects skipped stages and timestamps that move backwards", () => {
    const initial = createStingerOperation({ id: "op-5", kind: "build", now: "2026-12-09T10:00:00.000Z" });
    expect(() => transitionStingerOperation(initial, "completed", "2026-12-09T10:01:00.000Z")).toThrow("Invalid STINGER operation transition");
    const executing = transitionStingerOperation(initial, "executing", "2026-12-09T10:01:00.000Z");
    expect(() => transitionStingerOperation(executing, "validating", "2026-12-09T10:00:30.000Z")).toThrow("timestamps cannot move backwards");
  });

  it("rejects transitions after a terminal state", () => {
    const initial = createStingerOperation({ id: "op-4", kind: "chat", now: "2026-12-09T10:00:00.000Z" });
    const executing = transitionStingerOperation(initial, "executing", "2026-12-09T10:00:30.000Z");
    const validating = transitionStingerOperation(executing, "validating", "2026-12-09T10:00:45.000Z");
    const completed = transitionStingerOperation(validating, "completed", "2026-12-09T10:01:00.000Z");
    expect(() => transitionStingerOperation(completed, "executing", "2026-12-09T10:02:00.000Z")).toThrow("terminal");
  });
});
