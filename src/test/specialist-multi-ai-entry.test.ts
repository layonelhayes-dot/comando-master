import { describe, expect, it } from "vitest";
import { validateSpecialistCollaborationInput } from "../lib/specialists/collaboration";

describe("component-scoped Multi-IA entry point", () => {
  it("accepts each registered specialist component", () => {
    const components = [
      "stinger", "ks-c", "ks-bt", "ks-3d", "ks-t", "ks-s", "ks-v",
      "ks-i", "ks-n", "ks-ts", "ks-f", "ks-db", "ks-m", "ks-p",
    ] as const;
    for (const component of components) {
      expect(() => validateSpecialistCollaborationInput({ component, prompt: "Review this component task." })).not.toThrow();
    }
  });

  it("rejects KSI as a component because KSI is the ecosystem, not a specialist", () => {
    expect(() => validateSpecialistCollaborationInput({
      component: "ksi" as never,
      prompt: "Review this task.",
    })).toThrow(/Componente inválido/);
  });

  it("rejects empty and oversized prompts or context", () => {
    expect(() => validateSpecialistCollaborationInput({ component: "ks-p", prompt: " " })).toThrow(/vazia/);
    expect(() => validateSpecialistCollaborationInput({ component: "ks-p", prompt: "x".repeat(30_001) })).toThrow(/limite/);
    expect(() => validateSpecialistCollaborationInput({ component: "ks-p", prompt: "ok", context: "x".repeat(30_001) })).toThrow(/contexto/);
  });
});


describe("specialist task dispatch with Multi-IA", () => {
  it("does not call external providers when the local permission gate rejects a task", async () => {
    const { invokeSpecialistTaskWithCollaboration } = await import("../lib/specialists/collaboration");
    const result = await invokeSpecialistTaskWithCollaboration({
      runtimeRequest: {
        requestId: "ksi-multi-ai-denied-01",
        component: "ks-i",
        operation: "report",
        input: { events: [] },
        grantedPermissions: [],
      },
      prompt: "Analise os indicadores do KS-I.",
    });
    expect(result.specialist.ok).toBe(false);
    expect(result.collaboration).toBeNull();
    expect(result.collaborationSkippedReason).toContain("não foram convocados");
  });

  it("does not bypass development-only component gates to reach external providers", async () => {
    const { invokeSpecialistTaskWithCollaboration } = await import("../lib/specialists/collaboration");
    const result = await invokeSpecialistTaskWithCollaboration({
      runtimeRequest: {
        requestId: "ksi-multi-ai-disabled-01",
        component: "ks-db",
        operation: "inspect",
        input: {},
        grantedPermissions: ["database:read"],
      },
      prompt: "Analise a estrutura do banco.",
    });
    expect(result.specialist.ok).toBe(false);
    expect(result.collaboration).toBeNull();
    expect(result.specialist.event.errorCode).toBe("component_disabled");
  });
});
