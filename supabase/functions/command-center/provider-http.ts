/**
 * Bounds external model calls so a slow provider cannot hold an Edge Function
 * invocation indefinitely.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 30_000,
  timeoutMessage = "A solicitação excedeu o tempo limite. Tente novamente.",
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(timeoutMessage);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

/** AI providers receive a longer deadline than ordinary API requests. */
export function fetchModelWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 45_000,
): Promise<Response> {
  return fetchWithTimeout(
    input,
    init,
    timeoutMs,
    "O provedor de IA excedeu o tempo limite. Tente novamente.",
  );
}
