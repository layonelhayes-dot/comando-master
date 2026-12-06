/**
 * Encode Git refs as URL path segments without escaping the slash separators.
 * GitHub expects refs such as feature/stinger-work to remain nested path segments.
 */
export function githubBranchRefPath(branch: string): string {
  const value = typeof branch === "string" ? branch.trim() : "";
  if (
    !value ||
    value.length > 200 ||
    !/^[A-Za-z0-9._/-]+$/.test(value) ||
    value.startsWith("/") ||
    value.endsWith("/") ||
    value.split("/").some(segment => segment === "." || segment === "..") ||
    value.includes("//")
  ) {
    throw new Error("Nome de branch inválido.");
  }
  return value.split("/").map(encodeURIComponent).join("/");
}

/** Keep CI evidence scoped to the branch currently selected by STINGER. */
export function githubActionsRunsPath(branch: string): string {
  const safeBranch = githubBranchRefPath(branch);
  return `/actions/runs?branch=${encodeURIComponent(safeBranch)}&per_page=8`;
}
