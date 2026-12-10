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

export type StingerProviderName = "openai" | "gemini" | "nemotron";

export async function runStingerProviderChain<T>(
  providers: Record<StingerProviderName, (() => Promise<T>) | null>,
  onFallback?: (provider: StingerProviderName) => void,
): Promise<T> {
  const configured = (["openai", "gemini", "nemotron"] as const)
    .filter(name => providers[name] !== null);
  if (!configured.length) throw new Error("Nenhum provedor de IA está disponível.");

  let lastError: unknown;
  for (let index = 0; index < configured.length; index++) {
    const name = configured[index];
    const provider = providers[name];
    if (!provider) continue;
    try {
      if (index > 0) onFallback?.(name);
      return await provider();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Todos os provedores de IA estão indisponíveis.");
}
