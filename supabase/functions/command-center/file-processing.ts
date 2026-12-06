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

function safeUnzip(base64: string): Record<string, Uint8Array> {
  const bytes = decodeBase64(base64);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minimum = Math.max(0, bytes.byteLength - 65_557);
  let endRecord = -1;
  for (let offset = bytes.byteLength - 22; offset >= minimum; offset--) {
    if (view.getUint32(offset, true) === 0x06054b50) { endRecord = offset; break; }
  }
  if (endRecord < 0) throw new Error("ZIP inválido: diretório central não encontrado.");
  if (view.getUint16(endRecord + 4, true) !== 0 || view.getUint16(endRecord + 6, true) !== 0) throw new Error("ZIP multidisco não é suportado.");
  const entries = view.getUint16(endRecord + 10, true);
  const centralOffset = view.getUint32(endRecord + 16, true);
  if (entries > MAX_ARCHIVE_FILES || centralOffset >= endRecord) throw new Error("ZIP excede os limites de estrutura.");
  let offset = centralOffset;
  let totalUncompressed = 0;
  const decoder = new TextDecoder();
  for (let index = 0; index < entries; index++) {
    if (offset + 46 > endRecord || view.getUint32(offset, true) !== 0x02014b50) throw new Error("ZIP inválido: entrada do diretório central corrompida.");
    const compressed = view.getUint32(offset + 20, true);
    const uncompressed = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    if (compressed === 0xffffffff || uncompressed === 0xffffffff) throw new Error("ZIP64 não é suportado neste fluxo.");
    const nameStart = offset + 46;
    const next = nameStart + nameLength + extraLength + commentLength;
    if (next > endRecord) throw new Error("ZIP inválido: diretório central truncado.");
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    if (!safeArchivePath(name.replace(/\/$/, "") || name)) throw new Error("O ZIP contém caminho inseguro: " + name);
    totalUncompressed += uncompressed;
    if (totalUncompressed > MAX_EXTRACTED_BYTES) throw new Error("O ZIP excede 10 MB descompactados.");
    offset = next;
  }
  return unzipSync(bytes);
}
function xmlText(xml: string): string {
  return xml.replace(/<w:tab\b[^>]*\/>/g, "\t").replace(/<w:br\b[^>]*\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
}

export function inspectArchive(base64: string): ProcessedFile[] {
  const archive = safeUnzip(base64);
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


function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function parseCsvRows(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  const input = source.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index++) {
    const character = input[index];
    if (quoted && character === '"' && input[index + 1] === '"') { field += '"'; index++; }
    else if (character === '"') quoted = !quoted;
    else if (!quoted && character === ",") { row.push(field); field = ""; }
    else if (!quoted && (character === "\n" || character === "\r")) {
      if (character === "\r" && input[index + 1] === "\n") index++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += character;
  }
  if (quoted) throw new Error("CSV contém aspas sem fechamento.");
  if (field || row.length) { row.push(field); rows.push(row); }
  if (rows.length > 10001) throw new Error("Planilha excede 10 mil linhas.");
  if (rows.some(item => item.length > 200)) throw new Error("Planilha excede 200 colunas.");
  return rows;
}
function columnName(index: number): string {
  let value = index + 1, result = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

export async function createOfficeFile(kind: "pdf" | "docx" | "xlsx", content: string): Promise<{ base64: string; mimeType: string; size: number }> {
  if (typeof content !== "string" || !content.trim() || content.length > 500000) throw new Error("Conteúdo vazio ou excede 500 KB.");
  let output: Uint8Array;
  let mimeType: string;
  if (kind === "pdf") {
    const { PDFDocument, StandardFonts } = await import("npm:pdf-lib@1.17.1");
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    const lines = content.replace(/\r\n?/g, "\n").split("\n").flatMap(line => {
      const chunks: string[] = [];
      for (let offset = 0; offset < Math.max(line.length, 1); offset += 92) chunks.push(line.slice(offset, offset + 92));
      return chunks;
    });
    for (let offset = 0; offset < lines.length; offset += 54) {
      const page = document.addPage([595.28, 841.89]);
      let y = 790;
      for (const line of lines.slice(offset, offset + 54)) {
        page.drawText(line.replace(/[^\x20-\xFF]/g, "?"), { x: 48, y, size: 10, font });
        y -= 13;
      }
    }
    output = await document.save();
    mimeType = "application/pdf";
  } else if (kind === "docx") {
    const paragraphs = content.replace(/\r\n?/g, "\n").split("\n")
      .map(line => '<w:p><w:r><w:t xml:space="preserve">' + escapeXml(line) + "</w:t></w:r></w:p>").join("");
    output = zipSync({
      "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
      "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
      "word/document.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + paragraphs + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>'),
    }, { level: 6 });
    mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  } else {
    let rows: string[][];
    const trimmed = content.trim();
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      const value = JSON.parse(trimmed);
      const records = Array.isArray(value) ? value : Object.entries(value).map(([key, item]) => ({ key, value: item }));
      if (records.length > 10000 || records.some(item => !item || typeof item !== "object" || Array.isArray(item))) throw new Error("XLSX exige uma lista de objetos JSON com até 10 mil linhas.");
      const headers = [...new Set(records.flatMap(item => Object.keys(item)))].slice(0, 200);
      rows = [headers, ...records.map(item => headers.map(header => String((item as Record<string, unknown>)[header] ?? "")))];
    } else rows = parseCsvRows(content);
    if (!rows.length) throw new Error("Não há linhas para criar a planilha.");
    const shared = [...new Set(rows.flat().slice(0, 200000))];
    const sharedIndex = new Map(shared.map((value, index) => [value, index]));
    const sheetRows = rows.map((row, rowIndex) => '<row r="' + (rowIndex + 1) + '">' + row.map((value, columnIndex) => '<c r="' + columnName(columnIndex) + (rowIndex + 1) + '" t="s"><v>' + (sharedIndex.get(value) ?? 0) + "</v></c>").join("") + "</row>").join("");
    output = zipSync({
      "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>'),
      "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
      "xl/workbook.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets></workbook>'),
      "xl/_rels/workbook.xml.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>'),
      "xl/sharedStrings.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + shared.length + '" uniqueCount="' + shared.length + '">' + shared.map(value => '<si><t xml:space="preserve">' + escapeXml(value) + "</t></si>").join("") + "</sst>"),
      "xl/worksheets/sheet1.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + sheetRows + "</sheetData></worksheet>"),
    }, { level: 6 });
    mimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  if (output.byteLength > MAX_FILE_BYTES) throw new Error("O arquivo gerado excede 5 MB.");
  return { base64: encodeBase64(output), mimeType, size: output.byteLength };
}
