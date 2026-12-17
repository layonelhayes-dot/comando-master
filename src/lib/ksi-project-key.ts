/** Validates the immutable owner/repository identifier used for project-scoped state and GitHub operations. */
export function isValidKsiProjectKey(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 205) return false;
  const parts = value.split("/");
  return parts.length === 2 && parts.every((part) =>
    part.length >= 1 && part.length <= 100
    && /^[A-Za-z0-9_.-]+$/.test(part)
    && part !== "." && part !== ".."
    && !part.toLowerCase().endsWith(".git")
  );
}
