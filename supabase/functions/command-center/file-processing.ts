import { strFromU8, strToU8, unzipSync, zipSync } from "npm:fflate@0.8.2";

export type ProcessedFile = { name: string; mimeType: string; size: number; content?: string; base64?: string };
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ARCHIVE_FILES = 100;
const MAX_EXTRACTED_BYTES = 10 * 1024 * 1024;

function decodeBase64(value: string): Uint8Array {
  if (typeof value !== "string" || value.length > Math.ceil(MAX_FILE_BYTES * 4 / 3) + 8 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new Error("Arquivo Base64 inválido ou muito grande.");
  const binary = atob(value);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}
function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function safeArchivePath(path: string): boolean {
  return Boolean(path) && path.length <= 500 && !path.startsWith("/") && !path.includes("\\") &&
    path.split("/").every(part => Boolean(part) && part !== "." && part !== "..");
}
function xmlText(xml: string): string {
  return xml.replace(/<w:tab\b[^>]*\/>/g, "\t").replace(/<w:br\b[^>]*\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
}

export function inspectArchive(base64: string): ProcessedFile[] {
  const archive = unzipSync(decodeBase64(base64));
  const entries = Object.entries(archive).filter(([name]) => !name.endsWith("/"));
  if (entries.length > MAX_ARCHIVE_FILES) throw new Error("O ZIP contém mais de 100 arquivos.");
  let total = 0;
  return entries.map(([name, bytes]) => {
    if (!safeArchivePath(name)) throw new Error("O ZIP contém caminho inseguro: " + name);
    total += bytes.byteLength;
    if (total > MAX_EXTRACTED_BYTES) throw new Error("O conteúdo descompactado excede 10 MB.");
    const isText = /\.(?:txt|md|json|csv|xml|html|css|js|ts|tsx|jsx|yml|yaml|toml|sql|py|java|kt|swift|go|rs)$/i.test(name);
    return { name, mimeType: isText ? "text/plain" : "application/octet-stream", size: bytes.byteLength,
      ...(isText ? { content: strFromU8(bytes).slice(0, 100000) } : { base64: encodeBase64(bytes) }) };
  });
}

export function createArchive(input: unknown): { base64: string; size: number; files: number } {
  if (!Array.isArray(input) || input.length < 1 || input.length > MAX_ARCHIVE_FILES) throw new Error("Informe de 1 a 100 arquivos para compactar.");
  const entries: Record<string, Uint8Array> = {};
  for (const raw of input) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Entrada de arquivo inválida.");
    const file = raw as Record<string, unknown>;
    const name = typeof file.name === "string" ? file.name : "";
    if (!safeArchivePath(name) || name.endsWith("/") || name.length > 240 || entries[name]) throw new Error("Nome de arquivo inválido ou duplicado.");
    let bytes: Uint8Array;
    if (typeof file.content === "string" && file.content.length <= 100000) bytes = strToU8(file.content);
    else if (typeof file.base64 === "string") bytes = decodeBase64(file.base64);
    else throw new Error("Cada arquivo precisa ter conteúdo textual ou Base64.");
    entries[name] = bytes;
  }
  const output = zipSync(entries, { level: 6 });
  if (output.byteLength > MAX_FILE_BYTES) throw new Error("O ZIP final excede 5 MB.");
  return { base64: encodeBase64(output), size: output.byteLength, files: Object.keys(entries).length };
}

export async function extractOfficeText(base64: string, kind: "docx" | "xlsx" | "pdf"): Promise<{ text: string; sheets?: string[] }> {
  if (kind === "pdf") {
    const bytes = decodeBase64(base64);
    const pdfjs = await import("npm:pdfjs-dist@4.10.38/legacy/build/pdf.mjs");
    const document = await pdfjs.getDocument({ data: bytes, useWorkerFetch: false, isEvalSupported: false }).promise;
    if (document.numPages > 100) throw new Error("O PDF excede o limite de 100 páginas.");
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.map(item => ("str" in item ? item.str : "")).join(" "));
    }
    return { text: pages.join("\n").slice(0, 50000) };
  }
  const archive = unzipSync(decodeBase64(base64));
  if (kind === "docx") {
    const document = archive["word/document.xml"];
    if (!document) throw new Error("O DOCX não contém word/document.xml.");
    return { text: xmlText(strFromU8(document)).slice(0, 50000) };
  }
  const workbook = archive["xl/workbook.xml"];
  if (!workbook) throw new Error("O XLSX não contém xl/workbook.xml.");
  const shared = archive["xl/sharedStrings.xml"] ? [...strFromU8(archive["xl/sharedStrings.xml"]).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(match => xmlText(match[1])) : [];
  const sheets = Object.keys(archive).filter(path => /^xl\/worksheets\/sheet\d+\.xml$/.test(path)).sort();
  const text = sheets.slice(0, 30).map((path, index) => {
    const xml = strFromU8(archive[path]);
    const rows = [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].slice(0, 500).map(row =>
      [...row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)].map(cell => {
        const type = /\bt="([^"]+)"/.exec(cell[1])?.[1];
        const value = /<v>([\s\S]*?)<\/v>/.exec(cell[2])?.[1] ?? xmlText(cell[2]);
        return type === "s" ? (shared[Number(value)] ?? "") : xmlText(value);
      }).join("\t")
    );
    return "Planilha " + (index + 1) + "\n" + rows.join("\n");
  });
  return { text: text.join("\n\n").slice(0, 50000), sheets: sheets.map((_, index) => "Planilha " + (index + 1)) };
}
