/**
 * Runs the primary STINGER provider and uses the configured secondary provider
 * only when the primary is unavailable or fails.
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
      if (!fallback) throw error;
      onFallback?.();
    }
  }
  if (fallback) return fallback();
  throw new Error("Nenhum provedor de IA está disponível.");
}
