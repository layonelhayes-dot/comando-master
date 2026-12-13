export function validateSupabaseProjectUrl(value: unknown): URL {
  if (typeof value !== "string" || value.length === 0 || value.length > 300) {
    throw new Error("URL do Supabase inválida.");
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("URL do Supabase inválida.");
  }

  const match = parsed.hostname.toLowerCase().match(/^([a-z0-9]{20})\.supabase\.(co|in)$/);
  if (
    parsed.protocol !== "https:" ||
    !match ||
    parsed.username.length > 0 ||
    parsed.password.length > 0 ||
    parsed.port.length > 0 ||
    parsed.pathname !== "/" ||
    parsed.search.length > 0 ||
    parsed.hash.length > 0
  ) {
    throw new Error("A URL precisa ser a origem HTTPS exata de um projeto Supabase válido.");
  }

  return parsed;
}
