import { zipSync, strToU8 } from "npm:fflate@0.8.2";
import { createArchive, createOfficeFile, extractOfficeText, inspectArchive } from "./file-processing.ts";

Deno.test("file tools create and inspect bounded ZIP archives", () => {
  const created = createArchive([{ name: "notes/hello.txt", content: "Olá KSI" }, { name: "data.json", content: "{\"ok\":true}" }]);
  const files = inspectArchive(created.base64);
  if (files.length !== 2 || files.find(file => file.name === "notes/hello.txt")?.content !== "Olá KSI") {
    throw new Error("ZIP round-trip failed.");
  }
});

Deno.test("file tools reject archive path traversal", () => {
  const malicious = zipSync({ "../outside.txt": strToU8("unsafe") });
  let rejected = false;
  try {
    let binary = "";
    for (const byte of malicious) binary += String.fromCharCode(byte);
    inspectArchive(btoa(binary));
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("Path traversal was not rejected.");
});

Deno.test("file tools extract DOCX text without executing document content", async () => {
  const archive = zipSync({ "word/document.xml": strToU8("<w:document><w:body><w:p><w:r><w:t>Relatório KSI</w:t></w:r></w:p></w:body></w:document>") });
  let binary = "";
  for (const byte of archive) binary += String.fromCharCode(byte);
  const result = await extractOfficeText(btoa(binary), "docx");
  if (!result.text.includes("Relatório KSI")) throw new Error("DOCX text extraction failed.");
});

Deno.test("file tools extract XLSX shared-string cell values", async () => {
  const archive = zipSync({
    "xl/workbook.xml": strToU8("<workbook><sheets><sheet name=\"Dados\"/></sheets></workbook>"),
    "xl/sharedStrings.xml": strToU8("<sst><si><t>Produto</t></si><si><t>Caneta</t></si></sst>"),
    "xl/worksheets/sheet1.xml": strToU8("<worksheet><sheetData><row><c t=\"s\"><v>0</v></c></row><row><c t=\"s\"><v>1</v></c></row></sheetData></worksheet>"),
  });
  let binary = "";
  for (const byte of archive) binary += String.fromCharCode(byte);
  const result = await extractOfficeText(btoa(binary), "xlsx");
  if (!result.text.includes("Produto") || !result.text.includes("Caneta")) throw new Error("XLSX text extraction failed.");
});


Deno.test("file tools generate a DOCX that can be read back", async () => {
  const created = await createOfficeFile("docx", "Documento KSI\nLinha dois");
  const extracted = await extractOfficeText(created.base64, "docx");
  if (!extracted.text.includes("Documento KSI") || !extracted.text.includes("Linha dois")) throw new Error("DOCX generation round-trip failed.");
});

Deno.test("file tools generate an XLSX that can be read back", async () => {
  const created = await createOfficeFile("xlsx", "Produto,Quantidade\nCaneta,3");
  const extracted = await extractOfficeText(created.base64, "xlsx");
  if (!extracted.text.includes("Produto") || !extracted.text.includes("Caneta")) throw new Error("XLSX generation round-trip failed.");
});

Deno.test("file tools generate a valid PDF document", async () => {
  const created = await createOfficeFile("pdf", "Relatório KSI\nValidação PDF");
  const bytes = Uint8Array.from(atob(created.base64), character => character.charCodeAt(0));
  const header = new TextDecoder().decode(bytes.slice(0, 8));
  if (!header.startsWith("%PDF-") || created.mimeType !== "application/pdf") throw new Error("PDF generation failed.");
  const extracted = await extractOfficeText(created.base64, "pdf");
  if (!extracted.text.includes("Relatório KSI")) throw new Error("PDF text extraction failed.");
});


Deno.test("file tools reject ZIP bombs before decompression", () => {
  const bomb = zipSync({ "huge.txt": strToU8("A".repeat(11 * 1024 * 1024)) });
  let binary = "";
  for (const byte of bomb) binary += String.fromCharCode(byte);
  let rejected = false;
  try { inspectArchive(btoa(binary)); } catch { rejected = true; }
  if (!rejected) throw new Error("ZIP bomb metadata was not rejected.");
});
