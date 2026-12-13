/** Supabase Storage may report a missing object as HTTP 400 with NoSuchKey. */
export async function isMissingStorageObjectResponse(response: Response): Promise<boolean> {
  if (response.status === 404) return true;
  if (response.status !== 400) return false;

  const body = await response.clone().text().catch(() => "");
  if (!body) return false;

  let payload: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      payload = parsed as Record<string, unknown>;
    }
  } catch {
    // The S3-compatible Storage endpoint can return an XML error document.
  }

  const code = payload?.code ?? payload?.Code ?? payload?.errorCode;
  const error = payload?.error;
  const status = payload?.httpStatusCode ?? payload?.statusCode ?? payload?.userStatusCode;
  if (code === "NoSuchKey" || /<Code>\\s*NoSuchKey\\s*<\\/Code>/i.test(body)) return true;
  return error === "not_found" && (status === 404 || status === "404");
}
