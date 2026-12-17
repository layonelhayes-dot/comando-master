import { describe, expect, it, vi } from "vitest";
import {
  COMPONENT_TEAMS,
  MODE_TEAMS,
  resolveCollaborationTeam,
  runFixedTeamCollaboration,
  validateCollaborationRequest,
} from "../../supabase/functions/command-center/multi-ai-collaboration";

describe("Multi-IA fixed collaboration teams", () => {
  it("preserves the exact mode rosters", () => {
    expect(MODE_TEAMS.conversar).toEqual(["gemini"]);
    expect(MODE_TEAMS.planejar).toEqual(["chatgpt", "gemini", "claude"]);
    expect(MODE_TEAMS.analisar).toEqual(["gemini", "chatgpt"]);
    expect(MODE_TEAMS.criar).toEqual(["chatgpt", "gemini", "claude", "nemotron"]);
    expect(MODE_TEAMS["ks-3d"]).toEqual(["nemotron", "chatgpt", "gemini"]);
  });

  it("preserves the exact component rosters and keeps KSI out of the component roster", () => {
    expect(COMPONENT_TEAMS.stinger).toEqual(["chatgpt", "gemini", "claude", "nemotron", "deepseek"]);
    expect(COMPONENT_TEAMS["ks-c"]).toEqual(["chatgpt", "gemini", "claude"]);
    expect(COMPONENT_TEAMS["ks-3d"]).toEqual(["nemotron", "chatgpt", "gemini"]);
    expect(COMPONENT_TEAMS["ks-t"]).toEqual(["gemini", "chatgpt", "claude"]);
    expect(COMPONENT_TEAMS["ks-s"]).toEqual(["claude", "chatgpt", "gemini", "nemotron"]);
    expect(COMPONENT_TEAMS["ks-v"]).toEqual(["claude", "chatgpt", "gemini"]);
    expect(COMPONENT_TEAMS["ks-i"]).toEqual(["chatgpt", "gemini", "claude"]);
    expect(COMPONENT_TEAMS["ks-n"]).toEqual(["chatgpt", "gemini", "claude"]);
    expect(COMPONENT_TEAMS["ks-ts"]).toEqual(["chatgpt", "gemini", "claude"]);

    expect(COMPONENT_TEAMS["ks-bt"]).toEqual(["chatgpt", "gemini", "claude", "nemotron"]);
    expect(COMPONENT_TEAMS["ks-p"]).toEqual(["claude", "chatgpt", "gemini", "nemotron"]);
    expect(Object.keys(COMPONENT_TEAMS)).not.toContain("ksi");
    expect(Object.keys(COMPONENT_TEAMS)).not.toContain("ks-m");
    expect(resolveCollaborationTeam({ component: "ks-3d" })).toEqual(MODE_TEAMS["ks-3d"]);
  });

  it("blocks development-only KS-F and KS-DB before any provider invocation", async () => {
    const invoke = vi.fn(async () => "should not be called");
    await expect(runFixedTeamCollaboration(
      { taskId: "task-ks-f-0001", prompt: "Review Forge.", component: "ks-f" },
      invoke,
    )).rejects.toThrow(/permanece em desenvolvimento/);
    await expect(runFixedTeamCollaboration(
      { taskId: "task-ks-db-001", prompt: "Review Database.", component: "ks-db" },
      invoke,
    )).rejects.toThrow(/permanece em desenvolvimento/);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("requires exactly one fixed component or mode", () => {
    expect(() => validateCollaborationRequest({ taskId: "task-123456", prompt: "x", mode: "criar" })).not.toThrow();
    expect(() => validateCollaborationRequest({ taskId: "task-123456", prompt: "x", component: "ks-bt" })).not.toThrow();
    expect(() => validateCollaborationRequest({ taskId: "task-123456", prompt: "x" })).toThrow();
    expect(() => validateCollaborationRequest({ taskId: "task-123456", prompt: "x", component: "ks-bt", mode: "criar" })).toThrow();
  });

  it("rejects unknown modes and components instead of resolving an undefined team", () => {
    expect(() => validateCollaborationRequest({ taskId: "task-123456", prompt: "x", mode: "unknown" as never })).toThrow(/Modo inválido/);
    expect(() => validateCollaborationRequest({ taskId: "task-123456", prompt: "x", component: "unknown" as never })).toThrow(/Componente inválido/);
    expect(() => resolveCollaborationTeam({ component: "unknown" as never })).toThrow(/Componente inválido/);
    expect(() => resolveCollaborationTeam({ mode: "unknown" as never })).toThrow(/Modo inválido/);
  });

  it("convokes every member, runs peer review and reports full participation", async () => {
    const calls: string[] = [];
    const invoke = vi.fn(async ({ provider, phase }: { provider: string; phase: string }) => {
      calls.push(provider + ":" + phase);
      return provider + " " + phase + " response";
    });
    const result = await runFixedTeamCollaboration(
      { taskId: "task-123456", prompt: "Planeje uma arquitetura.", mode: "planejar" },
      invoke,
    );
    expect(result.team).toEqual(["chatgpt", "gemini", "claude"]);
    expect(result.complete).toBe(true);
    expect(Object.keys(result.contributions)).toHaveLength(3);
    expect(Object.keys(result.reviews)).toHaveLength(3);
    expect(calls).toHaveLength(6);
    expect(calls).toEqual(expect.arrayContaining([
      "chatgpt:independent", "gemini:independent", "claude:independent",
      "chatgpt:peer-review", "gemini:peer-review", "claude:peer-review",
    ]));
  });

  it("gives each fixed provider a distinct perspective without changing the roster", async () => {
    const systems: Record<string, string> = {};
    const result = await runFixedTeamCollaboration(
      { taskId: "task-lenses-0001", prompt: "Review a technical design.", mode: "planejar" },
      async ({ provider, system }) => {
        systems[provider] = system;
        return provider + " response";
      },
    );
    expect(result.complete).toBe(true);
    expect(systems.chatgpt).toContain("planejamento e resolução de problemas");
    expect(systems.gemini).toContain("análise ampla, pesquisa");
    expect(systems.claude).toContain("revisão crítica, arquitetura");
  });

  it("does not waste a self-review call for a single-provider mode", async () => {
    const invoke = vi.fn(async () => "Gemini response.");
    const result = await runFixedTeamCollaboration(
      { taskId: "task-single-0001", prompt: "Answer the user.", mode: "conversar" },
      invoke,
    );
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(result.complete).toBe(true);
    expect(result.attempts).toHaveLength(1);
    expect(result.attempts[0]?.phase).toBe("independent");
  });

  it("sends each reviewer only peer contributions and bounds the review context", async () => {
    const prompts: Record<string, string> = {};
    const invoke = vi.fn(async ({ provider, phase, prompt }: { provider: string; phase: string; prompt: string }) => {
      if (phase === "independent") return provider.toUpperCase() + "_UNIQUE_CONTRIBUTION";
      prompts[provider] = prompt;
      return provider + " reviewed";
    });
    const result = await runFixedTeamCollaboration(
      { taskId: "task-123456", prompt: "Review the team.", mode: "planejar" },
      invoke,
    );
    expect(result.complete).toBe(true);
    expect(result.attempts.every(attempt => Number.isFinite(attempt.durationMs) && attempt.durationMs >= 0)).toBe(true);
    expect(prompts.chatgpt).toContain("GEMINI_UNIQUE_CONTRIBUTION");
    expect(prompts.chatgpt).toContain("\nCONTRIBUIÇÕES DOS OUTROS MEMBROS:");
    expect(prompts.chatgpt).not.toContain("\\nCONTRIBUIÇÕES DOS OUTROS MEMBROS:");
    expect(prompts.chatgpt).toContain("CLAUDE_UNIQUE_CONTRIBUTION");
    expect(prompts.chatgpt).not.toContain("CHATGPT_UNIQUE_CONTRIBUTION");
    expect(prompts.gemini).not.toContain("GEMINI_UNIQUE_CONTRIBUTION");
    expect(prompts.claude).not.toContain("CLAUDE_UNIQUE_CONTRIBUTION");
  });

  it("preserves provider-reported token usage and only carries configured cost estimates", async () => {
    const result = await runFixedTeamCollaboration(
      { taskId: "task-usage-0001", prompt: "Count this request.", mode: "conversar" },
      async () => ({
        text: "Usage captured.",
        usage: {
          inputTokens: 12,
          outputTokens: 4,
          totalTokens: 16,
          estimatedCostUsdMicros: 23,
          costStatus: "estimated" as const,
        },
      }),
    );
    expect(result.attempts[0]).toMatchObject({
      provider: "gemini",
      status: "succeeded",
      usage: { inputTokens: 12, outputTokens: 4, totalTokens: 16, estimatedCostUsdMicros: 23, costStatus: "estimated" },
    });
  });

  it("ignores malformed provider token usage instead of persisting invalid telemetry", async () => {
    const result = await runFixedTeamCollaboration(
      { taskId: "task-usage-0002", prompt: "Count this request.", mode: "conversar" },
      async () => ({
        text: "Usage absent.",
        usage: { inputTokens: -1, outputTokens: 4, totalTokens: 3 },
      }),
    );
    expect(result.attempts[0]?.status).toBe("succeeded");
    expect(result.attempts[0]?.usage).toBeUndefined();
  });

  it("classifies provider failures without retaining raw error details", async () => {
    const cases = [
      { message: "CLAUDE_MODEL_ID não configurado", code: "provider_model_not_configured" },
      { message: "credencial gemini não configurada", code: "provider_not_configured" },
      { message: "HTTP 429 rate limit exceeded", code: "provider_rate_limited" },
      { message: "HTTP 401 invalid API key", code: "provider_auth_failed" },
    ];
    for (const item of cases) {
      const result = await runFixedTeamCollaboration(
        { taskId: "task-error-" + item.code, prompt: "Run the provider.", mode: "conversar" },
        async () => { throw new Error(item.message); },
      );
      expect(result.complete).toBe(false);
      expect(result.attempts[0]).toMatchObject({ status: "failed", errorCode: item.code });
      expect(JSON.stringify(result.attempts)).not.toContain(item.message);
    }
  });

  it("never silently replaces an unavailable provider and marks collaboration incomplete", async () => {
    const invoke = vi.fn(async ({ provider }: { provider: string }) => {
      if (provider === "claude") throw new Error("provider timeout");
      return provider + " response";
    });
    const result = await runFixedTeamCollaboration(
      { taskId: "task-123456", prompt: "Analise o projeto.", mode: "planejar" },
      invoke,
    );
    expect(result.team).toEqual(["chatgpt", "gemini", "claude"]);
    expect(result.complete).toBe(false);
    expect(result.attempts.some(item => item.provider === "claude" && item.phase === "independent" && item.status === "failed")).toBe(true);
    expect(result.synthesisInput).toContain("claude=falhou");
    expect(result.reviews.claude).toBeUndefined();
  });
  it("uses the exact explicit user roster instead of the mode defaults", async () => {
    const calls: string[] = [];
    const result = await runFixedTeamCollaboration(
      { taskId: "task-custom-team-01", prompt: "Review a change.", mode: "planejar", team: ["deepseek", "claude"] },
      async ({ provider, phase }) => {
        calls.push(provider + ":" + phase);
        return provider + " response";
      },
    );
    expect(result.team).toEqual(["deepseek", "claude"]);
    expect(result.complete).toBe(true);
    expect(calls).toEqual(expect.arrayContaining([
      "deepseek:independent", "claude:independent",
      "deepseek:peer-review", "claude:peer-review",
    ]));
    expect(calls).toHaveLength(4);
    expect(calls.some(call => call.startsWith("chatgpt:") || call.startsWith("gemini:"))).toBe(false);
  });

  it("rejects malformed explicit provider rosters before invoking any provider", async () => {
    const invoke = vi.fn(async () => "unexpected");
    const invalidTeams = [
      [],
      ["gemini", "gemini"],
      ["gemini", "unknown"],
      ["chatgpt", "gemini", "claude", "nemotron", "deepseek", "unknown"],
    ];
    for (const team of invalidTeams) {
      await expect(runFixedTeamCollaboration(
        { taskId: "task-invalid-roster", prompt: "Review this.", mode: "planejar", team: team as never },
        invoke,
      )).rejects.toThrow();
    }
    expect(invoke).not.toHaveBeenCalled();
  });

  it("keeps every selected provider in the result when one selected provider is unavailable", async () => {
    const result = await runFixedTeamCollaboration(
      { taskId: "task-unavailable-roster", prompt: "Review this.", mode: "criar", team: ["deepseek", "claude"] },
      async ({ provider }) => {
        if (provider === "claude") throw new Error("provider timeout");
        return "DeepSeek response";
      },
    );
    expect(result.team).toEqual(["deepseek", "claude"]);
    expect(result.complete).toBe(false);
    expect(result.attempts).toEqual(expect.arrayContaining([
      expect.objectContaining({ provider: "deepseek", phase: "independent", status: "succeeded" }),
      expect.objectContaining({ provider: "claude", phase: "independent", status: "failed" }),
    ]));
    expect(result.synthesisInput).toContain("claude=falhou");
  });

});
