/**
 * Bounds external model calls so a slow provider cannot hold an Edge Function
 * invocation indefinitely.
 */
export async function fetchModelWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 45_000,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("O provedor de IA excedeu o tempo limite. Tente novamente.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
