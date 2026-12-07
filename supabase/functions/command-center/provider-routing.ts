/**
 * Only transient provider failures may trigger a fallback. Authentication,
 * billing, invalid-request and permission errors must remain visible.
 */
export function isTransientProviderError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /(?:\b429\b|\b5\d\d\b|timeout|temporar|rate.?limit|network|fetch failed|connection reset|econn)/i.test(message);
}

/**
 * Runs the primary STINGER provider and uses the configured secondary provider
 * only when the primary is unavailable for a transient reason.
 */
export async function runWithProviderFallback<T>(
  primary: (() => Promise<T>) | null,
  fallback: (() => Promise<T>) | null,
  onFallback?: () => void,
): Promise<T> {
  if (primary) {
    try {
      return await primary();
    } catch (error) {
      if (!fallback || !isTransientProviderError(error)) throw error;
      onFallback?.();
    }
  }
  if (fallback) return fallback();
  throw new Error("Nenhum provedor de IA está disponível.");
}
