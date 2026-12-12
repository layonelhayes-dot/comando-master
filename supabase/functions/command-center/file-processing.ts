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

async function inflatePdfStream(bytes: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const stream = new Blob([copy.buffer]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function decodePdfLiteral(value: string): string {
  let result = "";
  for (let index = 0; index < value.length; index++) {
    const character = value[index];
    if (character !== "\\" || index + 1 >= value.length) { result += character; continue; }
    const next = value[++index];
    const escapes: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" };
    if (/[0-7]/.test(next)) {
      let octal = next;
      for (let count = 0; count < 2 && /[0-7]/.test(value[index + 1] ?? ""); count++) octal += value[++index];
      result += String.fromCharCode(parseInt(octal, 8));
    } else result += escapes[next] ?? next;
  }
  return result;
}

function decodePdfHex(value: string): string {
  const normalized = value.replace(/\s/g, "").replace(/>$/, "");
  const padded = normalized.length % 2 ? normalized + "0" : normalized;
  const bytes = Uint8Array.from(padded.match(/.{2}/g) ?? [], pair => parseInt(pair, 16));
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let result = "";
    for (let index = 2; index + 1 < bytes.length; index += 2) result += String.fromCharCode((bytes[index] << 8) | bytes[index + 1]);
    return result;
  }
  return new TextDecoder("windows-1252").decode(bytes);
}

function extractPdfTextOperators(source: string): string[] {
  const output: string[] = [];
  const textBlocks = source.match(/BT[\s\S]*?ET/g) ?? [];
  for (const block of textBlocks) {
    const tokens = /\(((?:\\.|[^\\)])*)\)\s*Tj|<([\da-fA-F\s]+)>\s*Tj|\[((?:\s|\([^)]*\)|<[^>]*>|-?\d+(?:\.\d+)?)+)\]\s*TJ/g;
    for (const match of block.matchAll(tokens)) {
      if (match[1] !== undefined) output.push(decodePdfLiteral(match[1]));
      else if (match[2] !== undefined) output.push(decodePdfHex(match[2]));
      else if (match[3] !== undefined) {
        const parts = [...match[3].matchAll(/\(((?:\\.|[^\\)])*)\)|<([\da-fA-F\s]+)>/g)];
        output.push(parts.map(part => part[1] !== undefined ? decodePdfLiteral(part[1]) : decodePdfHex(part[2] ?? "")).join(""));
      }
    }
  }
  return output;
}

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const source = new TextDecoder("latin1").decode(bytes);
  if (!source.startsWith("%PDF-")) throw new Error("O arquivo não possui uma assinatura PDF válida.");
  const streams: string[] = [];
  const streamPattern = /<<(.*?)>>\s*stream\r?\n/g;
  for (const match of source.matchAll(streamPattern)) {
    const start = (match.index ?? 0) + match[0].length;
    const end = source.indexOf("endstream", start);
    if (end < 0) continue;
    const raw = bytes.subarray(start, end - (source[end - 1] === "\r" ? 1 : 0));
    try {
      const decoded = /\/FlateDecode/.test(match[1]) ? await inflatePdfStream(raw) : raw;
      streams.push(new TextDecoder("latin1").decode(decoded));
    } catch {
      // Unsupported or malformed streams are skipped; extraction remains best-effort.
    }
  }
  const searchable = streams.length ? streams.join("\n") : source;
  const text = extractPdfTextOperators(searchable).join(" ");
  if (!text.trim()) throw new Error("Não foi possível extrair texto deste PDF. PDFs digitalizados, criptografados ou com fontes/estruturas especiais exigem OCR ou um leitor especializado.");
  return text.slice(0, 50000);
}

export async function extractOfficeText(base64: string, kind: "docx" | "xlsx" | "pdf"): Promise<{ text: string; sheets?: string[] }> {
  if (kind === "pdf") return { text: await extractPdfText(decodeBase64(base64)) };
  const archive = safeUnzip(base64);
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
    const lines = content.replace(/\r\n?/g, "\n").split("\n").flatMap(line => {
      const chunks: string[] = [];
      for (let offset = 0; offset < Math.max(line.length, 1); offset += 92) chunks.push(line.slice(offset, offset + 92));
      return chunks;
    });
    const pages: string[][] = [];
    for (let offset = 0; offset < lines.length; offset += 54) pages.push(lines.slice(offset, offset + 54));
    const objects: string[] = [];
    const pageIds: number[] = [];
    const fontId = 3;
    objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objects[fontId] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    pages.forEach((pageLines, pageIndex) => {
      const pageId = 4 + pageIndex * 2;
      const streamId = pageId + 1;
      pageIds.push(pageId);
      const commands = pageLines.map((line, lineIndex) => {
        const bytes = Uint8Array.from([...line].map(character => character.codePointAt(0)! <= 255 ? character.codePointAt(0)! : 63));
        const hex = [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
        return `1 0 0 1 48 ${790 - lineIndex * 13} Tm <${hex}> Tj`;
      }).join("\n");
      const stream = `BT /F1 10 Tf ${commands} ET`;
      objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${streamId} 0 R >>`;
      objects[streamId] = `<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}\nendstream`;
    });
    objects[2] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
    let pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    const offsets = [0];
    for (let id = 1; id < objects.length; id++) {
      offsets[id] = new TextEncoder().encode(pdf).length;
      pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
    }
    const xrefOffset = new TextEncoder().encode(pdf).length;
    pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
    for (let id = 1; id < objects.length; id++) pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    output = new TextEncoder().encode(pdf);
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
