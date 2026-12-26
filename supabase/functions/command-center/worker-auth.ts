const MIN_SECRET_BYTES = 32;

function constantTimeEqual(provided: string, expected: string): boolean {
  const left = new TextEncoder().encode(provided);
  const right = new TextEncoder().encode(expected);
  if (left.length !== right.length || left.length < MIN_SECRET_BYTES) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  return difference === 0;
}

export function resolveStingerWorkerApiKey(env: Record<string, string | undefined>): string {
  const secretKeysRaw = env.SUPABASE_SECRET_KEYS;
  if (secretKeysRaw) {
    try {
      const secretKeys = JSON.parse(secretKeysRaw) as Record<string, unknown>;
      if (typeof secretKeys.default === "string" && secretKeys.default.length >= MIN_SECRET_BYTES) {
        return secretKeys.default;
      }
    } catch {
      // Fall back to the legacy service_role environment variable during migration.
    }
  }
  return env.SUPABASE_SERVICE_ROLE_KEY ?? env.service_role_key ?? env.SERVICE_ROLE_KEY ?? "";
}

/**
 * The private worker endpoint requires the project's Supabase API key and
 * the independent STINGER worker secret. API keys belong in the apikey header,
 * not Authorization Bearer; the handler performs this check itself.
 */
export function isAuthorizedStingerWorkerRequest(
  headers: Headers,
  expectedApiKey: string,
  workerSecret: string,
): boolean {
  if (!expectedApiKey || !workerSecret) return false;
  const apiKey = headers.get("apikey") ?? "";
  const suppliedWorkerSecret = headers.get("x-stinger-worker-secret") ?? "";
  return constantTimeEqual(apiKey, expectedApiKey)
    && constantTimeEqual(suppliedWorkerSecret, workerSecret);
}
