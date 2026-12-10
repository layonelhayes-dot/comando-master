import { describe, expect, it } from "vitest";
import { validateKsiNativeSpec } from "../../supabase/functions/command-center/ks-c-spec";

type NativeSpec = {
  start: string;
  screens: Array<{
    id: string;
    title: string;
    message?: string;
    showRecords?: boolean;
    fields?: Array<{ id: string; label: string; required?: boolean; maxLength?: number }>;
    actions?: Array<{ label: string; type: string; target?: string }>;
  }>;
};

function validSpec(): NativeSpec {
  return {
    start: "home",
    screens: [
      {
        id: "home",
        title: "Início",
        message: "Bem-vindo",
        actions: [{ label: "Abrir", type: "navigate", target: "cadastro" }],
      },
      {
        id: "cadastro",
        title: "Cadastro",
        message: "Registros locais",
        showRecords: true,
        fields: [{ id: "nome", label: "Nome", required: true, maxLength: 80 }],
        actions: [{ label: "Salvar", type: "save_record" }, { label: "Limpar", type: "reset_records" }],
      },
    ],
  };
}

describe("KS-C native specification security contract", () => {
  it("accepts a supported multi-screen local CRUD application", () => {
    expect(validateKsiNativeSpec(validSpec())).toBe(true);
  });

  it("rejects null, arrays and malformed roots", () => {
    expect(validateKsiNativeSpec(null)).toBe(false);
    expect(validateKsiNativeSpec([])).toBe(false);
    expect(validateKsiNativeSpec({ screens: [] })).toBe(false);
  });

  it("rejects more than twelve screens", () => {
    const spec = validSpec();
    spec.screens = Array.from({ length: 13 }, (_, index) => ({
      id: "screen" + index,
      title: "Tela",
      message: "",
    }));
    spec.start = "screen0";
    expect(validateKsiNativeSpec(spec)).toBe(false);
  });

  it("requires a nonempty title but accepts an omitted optional message", () => {
    const spec = validSpec();
    delete spec.screens[0]!.message;
    expect(validateKsiNativeSpec(spec)).toBe(true);
    spec.screens[0]!.title = "";
    expect(validateKsiNativeSpec(spec)).toBe(false);
  });

  it("rejects duplicate and malformed screen identifiers", () => {
    const spec = validSpec();
    spec.screens[1]!.id = "home";
    expect(validateKsiNativeSpec(spec)).toBe(false);
  });

  it("rejects unknown screen properties and executable action types", () => {
    const extra = validSpec();
    (extra.screens[0] as Record<string, unknown>).script = "unsafe";
    expect(validateKsiNativeSpec(extra)).toBe(false);
    const action = validSpec();
    action.screens[0].actions = [{ label: "Executar", type: "shell" }];
    expect(validateKsiNativeSpec(action)).toBe(false);
  });

  it("rejects navigation to a missing screen", () => {
    const spec = validSpec();
    spec.screens[0]!.actions = [{ label: "Abrir", type: "navigate", target: "missing" }];
    expect(validateKsiNativeSpec(spec)).toBe(false);
  });

  it("requires visible records for local record actions", () => {
    const spec = validSpec();
    spec.screens[1]!.showRecords = false;
    expect(validateKsiNativeSpec(spec)).toBe(false);
  });

  it("requires form fields for save actions", () => {
    const spec = validSpec();
    spec.screens[1]!.fields = [];
    expect(validateKsiNativeSpec(spec)).toBe(false);
  });

  it("rejects boolean values masquerading as field lengths", () => {
    const spec = validSpec();
    const field = spec.screens[1]!.fields![0]! as unknown as Record<string, unknown>;
    field["maxLength"] = true;
    expect(validateKsiNativeSpec(spec)).toBe(false);
  });

  it("rejects duplicate field ids and unknown action properties", () => {
    const fields = validSpec();
    fields.screens[1]!.fields!.push({ id: "nome", label: "Outro" });
    expect(validateKsiNativeSpec(fields)).toBe(false);
    const action = validSpec();
    const firstAction = action.screens[0]!.actions![0]! as unknown as Record<string, unknown>;
    firstAction["code"] = "unexpected";
    expect(validateKsiNativeSpec(action)).toBe(false);
  });
});
