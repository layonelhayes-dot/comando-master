export async function validateIntegrationProject(project: unknown): Promise<{key:string;display:string}> {
  if (typeof project !== "string" || project.length > 205) throw new Error("Identificador do projeto inválido.");
  const parts = project.includes("/") ? project.split("/") : [project];
  if (parts.length > 2 || !parts.every(part => /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(part))) {
    throw new Error("Informe o projeto como proprietário/repositório.");
  }
  const display = parts.map(part => part.toLowerCase()).join("/");
  // The database key is a stable, collision-resistant slug. The readable owner/repo
  // remains in metadata so two owners with the same repository name stay isolated.
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(display));
  const hash = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2,"0")).join("");
  return { key: "repo-" + hash.slice(0,40), display };
}


/** Resolves the credential vault namespace. KSI credentials use a dedicated namespace;
 * project credentials are always hashed from the exact owner/repository identity. */
export async function resolveIntegrationScope(scope: unknown, projectValue: unknown): Promise<{key:string;display:string;scope:"ksi"|"project"}> {
  if (scope === "ksi") return { key:"global", display:"KSI", scope:"ksi" };
  if (scope === "project") return { ...(await validateIntegrationProject(projectValue)), scope:"project" };
  throw new Error("Escopo de credenciais inválido.");
}
