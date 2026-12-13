/**
 * Bounds external HTTP work, including response-body consumption. The timeout
 * signal stays attached to the Response stream after fetch() resolves, so a
 * provider cannot evade the deadline by sending headers and then stalling.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 30_000,
  timeoutMessage = "A solicitação excedeu o tempo limite. Tente novamente.",
): Promise<Response> {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = init.signal
    ? AbortSignal.any([init.signal, timeoutSignal])
    : timeoutSignal;
  try {
    return await fetch(input, { ...init, signal });
  } catch (error) {
    if (timeoutSignal.aborted) {
      throw new Error(timeoutMessage);
    }
    throw error;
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
