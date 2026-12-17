export type ProgrammerFile = Readonly<{
  path: string;
  sha: string;
  content: string;
  truncated: false;
}>;

export type ProgrammerPatchProposal = Readonly<{
  path: string;
  baseSha: string;
  originalContent: string;
  proposedContent: string;
  status: "awaiting_owner_approval";
  writePerformed: false;
}>;

type FetchLike = typeof fetch;
type GitHubContentResponse = {
  type?: string;
  encoding?: string;
  size?: number;
  sha?: string;
  content?: string;
};

const MAX_FILE_BYTES = 50_000;
const SECRET_PATTERN = /(?:api[_-]?key|secret|password|authorization|access[_-]?token|refresh[_-]?token|credential)\s*[:=]\s*\S+|\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{12,})\b|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
const BLOCKED_NAMES = new Set([".env", ".npmrc", ".pypirc", ".netrc", "credentials", "service-account.json"]);

function validateRepository(repository: string): void {
  const validShape = typeof repository === "string" &&
    /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repository);
  const segments = typeof repository === "string" ? repository.split("/") : [];
  if (!validShape || segments.length !== 2 ||
      segments.some(segment => segment === "." || segment === "..")) {
    throw new Error("Repositório GitHub inválido.");
  }
}

function validateRef(ref: string): void {
  const forbiddenCharacters = ["~", "^", ":", "?", "*", "[", "]"];
  const hasControlCharacter = Array.from(ref).some(character =>
    character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127
  );
  if (!ref || ref.length > 255 || ref.startsWith("-") || ref.includes("..") ||
      ref.includes("\\") || ref.includes("@{") || forbiddenCharacters.some(character => ref.includes(character)) ||
      hasControlCharacter || ref.endsWith("/") || ref.endsWith(".") || ref.endsWith(".lock")) {
    throw new Error("Branch ou referência Git inválida.");
  }
}

function validatePath(path: string): void {
  const parts = path.split("/");
  const filename = (parts.at(-1) ?? "").toLowerCase();
  if (!path || path.length > 240 || path.startsWith("/") || path.includes("\\") ||
      parts.some(part => !part || part === "." || part === ".." || part.endsWith(".") || part.endsWith(" ")) ||
      parts.some(part => [".git", ".ssh", ".aws", ".azure", ".gnupg"].includes(part.toLowerCase())) ||
      parts.some(part => part.toLowerCase() === ".env" || part.toLowerCase().startsWith(".env.")) ||
      BLOCKED_NAMES.has(filename) || [".pem", ".key", ".p12", ".pfx"].some(ext => filename.endsWith(ext))) {
    throw new Error("Caminho bloqueado ou inválido para leitura do Programmer.");
  }
}

function decodeText(content: string): string {
  const binary = atob(content.replaceAll("\n", ""));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (text.includes("\0") || new TextEncoder().encode(text).byteLength > MAX_FILE_BYTES) {
    throw new Error("O arquivo não é texto UTF-8 seguro ou excede 50 KB.");
  }
  if (SECRET_PATTERN.test(text)) throw new Error("Leitura bloqueada: o arquivo contém um padrão semelhante a credencial.");
  return text;
}

export function createKsiProgrammerTools(
  githubToken: string,
  options: { fetchImpl?: FetchLike } = {},
) {
  const token = typeof githubToken === "string" ? githubToken.trim() : "";
  if (!token) throw new Error("Acesso GitHub do KSI Programmer não configurado.");
  const fetchImpl = options.fetchImpl ?? fetch;

  async function readRepositoryFile(repository: string, ref: string, path: string): Promise<ProgrammerFile> {
    validateRepository(repository);
    validateRef(ref);
    validatePath(path);
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const url = "https://api.github.com/repos/" + repository + "/contents/" + encodedPath + "?ref=" + encodeURIComponent(ref);
    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      await response.text();
      throw new Error("GitHub não permitiu a leitura do arquivo (HTTP " + response.status + ").");
    }
    const item = await response.json() as GitHubContentResponse;
    if (item.type !== "file" || item.encoding !== "base64" || typeof item.sha !== "string" ||
        !/^[a-f0-9]{40}$/i.test(item.sha) || typeof item.content !== "string" ||
        typeof item.size !== "number" || item.size < 0 || item.size > MAX_FILE_BYTES) {
      throw new Error("O arquivo solicitado não é um arquivo de texto compatível ou excede o limite de leitura.");
    }
    return Object.freeze({ path, sha: item.sha, content: decodeText(item.content), truncated: false as const });
  }

  async function proposePatch(input: {
    repository: string;
    ref: string;
    path: string;
    expectedSha: string;
    proposedContent: string;
  }): Promise<ProgrammerPatchProposal> {
    if (!/^[a-f0-9]{40}$/i.test(input.expectedSha)) throw new Error("SHA base inválido para a proposta de alteração.");
    if (typeof input.proposedContent !== "string" || new TextEncoder().encode(input.proposedContent).byteLength > MAX_FILE_BYTES ||
        input.proposedContent.includes("\0") || SECRET_PATTERN.test(input.proposedContent)) {
      throw new Error("A proposta foi bloqueada por tamanho, conteúdo binário ou possível credencial.");
    }
    const current = await readRepositoryFile(input.repository, input.ref, input.path);
    if (current.sha !== input.expectedSha) throw new Error("A branch mudou desde a leitura. Releia o arquivo antes de propor alterações.");
    return Object.freeze({
      path: current.path,
      baseSha: current.sha,
      originalContent: current.content,
      proposedContent: input.proposedContent,
      status: "awaiting_owner_approval" as const,
      writePerformed: false as const,
    });
  }

  return Object.freeze({ readRepositoryFile, proposePatch });
}
