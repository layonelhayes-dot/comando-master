export function validateKsiNativeSpec(value: unknown): value is {
  start: string;
  screens: Array<Record<string, unknown>>;
} {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const spec = value as Record<string, unknown>;
  if (Object.keys(spec).some(key => !["start", "screens"].includes(key))) return false;
  if (!Array.isArray(spec.screens) || spec.screens.length < 1 || spec.screens.length > 12) return false;
  const screenIds = new Set<string>();
  const actionTypes = new Set(["navigate", "save_form", "reset_form", "save_record", "reset_records", "increment_counter", "reset_counter"]);
  for (const rawScreen of spec.screens) {
    if (!rawScreen || typeof rawScreen !== "object" || Array.isArray(rawScreen)) return false;
    const screen = rawScreen as Record<string, unknown>;
    if (Object.keys(screen).some(key => !["id", "title", "message", "showCounter", "showRecords", "fields", "actions"].includes(key))) return false;
    if (typeof screen.id !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(screen.id) || screenIds.has(screen.id)) return false;
    screenIds.add(screen.id);
    if (typeof screen.title !== "string" || screen.title.length < 1 || screen.title.length > 60) return false;
    const message = screen.message ?? "";
    if (typeof message !== "string" || message.length > 240) return false;
    if (screen.showCounter !== undefined && typeof screen.showCounter !== "boolean") return false;
    if (screen.showRecords !== undefined && typeof screen.showRecords !== "boolean") return false;
    const fields = screen.fields ?? [];
    if (!Array.isArray(fields) || fields.length > 12) return false;
    const fieldIds = new Set<string>();
    for (const rawField of fields) {
      if (!rawField || typeof rawField !== "object" || Array.isArray(rawField)) return false;
      const field = rawField as Record<string, unknown>;
      if (Object.keys(field).some(key => !["id", "label", "placeholder", "required", "maxLength"].includes(key))) return false;
      if (typeof field.id !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(field.id) || fieldIds.has(field.id)) return false;
      fieldIds.add(field.id);
      if (typeof field.label !== "string" || field.label.length < 1 || field.label.length > 40) return false;
      if (field.placeholder !== undefined && (typeof field.placeholder !== "string" || field.placeholder.length > 60)) return false;
      if (field.required !== undefined && typeof field.required !== "boolean") return false;
      if (field.maxLength !== undefined && (typeof field.maxLength !== "number" || !Number.isInteger(field.maxLength) || field.maxLength < 1 || field.maxLength > 200)) return false;
    }
    const actions = screen.actions ?? [];
    if (!Array.isArray(actions) || actions.length > 8) return false;
    for (const rawAction of actions) {
      if (!rawAction || typeof rawAction !== "object" || Array.isArray(rawAction)) return false;
      const action = rawAction as Record<string, unknown>;
      if (Object.keys(action).some(key => !["label", "type", "target"].includes(key))) return false;
      if (typeof action.label !== "string" || action.label.length < 1 || action.label.length > 32 ||
          typeof action.type !== "string" || !actionTypes.has(action.type)) return false;
      if (action.type === "navigate" && typeof action.target !== "string") return false;
      if (action.type !== "navigate" && action.target !== undefined) return false;
      if (["save_form", "reset_form", "save_record"].includes(action.type) && fields.length === 0) return false;
      if (["save_record", "reset_records"].includes(action.type) && screen.showRecords !== true) return false;
    }
  }
  if (typeof spec.start !== "string" || !screenIds.has(spec.start)) return false;
  for (const screen of spec.screens as Array<Record<string, unknown>>) {
    for (const action of (Array.isArray(screen.actions) ? screen.actions : []) as Array<Record<string, unknown>>) {
      if (action.type === "navigate" && (typeof action.target !== "string" || !screenIds.has(action.target))) return false;
    }
  }
  return true;
}
