/** Parse strict JSON objects returned by STINGER models, tolerating a single Markdown JSON fence. */
export function parseStingerModelJson<T extends Record<string, unknown> = Record<string, unknown>>(
  raw: unknown,
  label = "resposta do modelo",
): T {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new Error(`A ${label} veio vazia.`);
  }
  const value = raw.trim();
  const fenced = value.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const json = fenced?.[1]?.trim() ?? value;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error(`A ${label} contém JSON inválido.`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`A ${label} deve ser um objeto JSON.`);
  }
  return parsed as T;
}