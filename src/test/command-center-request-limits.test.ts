import { describe, expect, it } from "vitest";
import { getCommandRateLimit } from "../../supabase/functions/command-center/request-limits";

describe("STINGER per-user command rate limits", () => {
  it("limits expensive code execution more strictly than read-only requests", () => {
    expect(getCommandRateLimit("execute")).toEqual({ maxAttempts:2, windowSeconds:600 });
    expect(getCommandRateLimit("analyze")).toEqual({ maxAttempts:5, windowSeconds:600 });
    expect(getCommandRateLimit("github-tree")).toEqual({ maxAttempts:30, windowSeconds:300 });
  });

  it("sets bounded limits for chat, integration writes and workflow dispatch", () => {
    expect(getCommandRateLimit("chat")).toEqual({ maxAttempts:20, windowSeconds:300 });
    expect(getCommandRateLimit("integration-save")).toEqual({ maxAttempts:8, windowSeconds:600 });
    expect(getCommandRateLimit("github-dispatch")).toEqual({ maxAttempts:5, windowSeconds:600 });
  });

  it("uses a safe fallback for malformed and unknown actions", () => {
    expect(getCommandRateLimit({})).toEqual({ maxAttempts:10, windowSeconds:300 });
    expect(getCommandRateLimit("unrecognized-action")).toEqual({ maxAttempts:30, windowSeconds:300 });
  });
});
