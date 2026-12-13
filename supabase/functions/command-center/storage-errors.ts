/** Supabase Storage maps an underlying missing-object 404 to an HTTP 400 response. */
export async function isMissingStorageObjectResponse(response: Response): Promise<boolean> {
  if (response.status === 404) return true;
  if (response.status !== 400) return false;

  const payload = await response.clone().json().catch(() => null) as {
    httpStatusCode?: unknown;
    code?: unknown;
    error?: unknown;
  } | null;

  return payload?.httpStatusCode === 404 && payload.code === "NoSuchKey" && payload.error === "not_found";
}
