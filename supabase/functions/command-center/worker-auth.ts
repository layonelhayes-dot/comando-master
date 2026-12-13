const MIN_SECRET_BYTES = 32;

function constantTimeEqual(provided: string, expected: string): boolean {
  const left = new TextEncoder().encode(provided);
  const right = new TextEncoder().encode(expected);
  if (left.length !== right.length || left.length < MIN_SECRET_BYTES) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  return difference === 0;
}

/**
 * The private worker endpoint requires both the Supabase service-role
 * credential and the independently generated STINGER worker secret.
 * Neither credential is accepted as a substitute for the other.
 */
export function isAuthorizedStingerWorkerRequest(
  headers: Headers,
  serviceRoleKey: string,
  workerSecret: string,
): boolean {
  if (!serviceRoleKey || !workerSecret) return false;
  const authorization = headers.get("Authorization") ?? "";
  const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const apiKey = headers.get("apikey") ?? "";
  const suppliedWorkerSecret = headers.get("x-stinger-worker-secret") ?? "";
  return constantTimeEqual(bearer, serviceRoleKey)
    && constantTimeEqual(apiKey, serviceRoleKey)
    && constantTimeEqual(suppliedWorkerSecret, workerSecret);
}
