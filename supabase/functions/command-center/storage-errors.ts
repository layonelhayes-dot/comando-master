/** Supabase Storage can expose a missing object as HTTP 400 with code NoSuchKey. */
export async function isMissingStorageObjectResponse(response: Response): Promise<boolean> {
  if (response.status === 404) return true;
  if (response.status !== 400) return false;

  const payload = await response.clone().json().catch(() => null) as {
    httpStatusCode?: unknown;
    statusCode?: unknown;
    userStatusCode?: unknown;
    code?: unknown;
    error?: unknown;
  } | null;

  // Current Storage responses may use the documented { code, message } shape,
  // while older responses expose the wrapped 404 details in legacy fields.
  return payload?.code === "NoSuchKey" ||
    (payload?.error === "not_found" && (payload.httpStatusCode === 404 || payload.statusCode === 404));
}
