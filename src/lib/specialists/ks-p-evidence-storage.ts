const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const PHANTOM_EVIDENCE_MAX_BYTES = 50 * 1024 * 1024;
const MAX_BYTES = PHANTOM_EVIDENCE_MAX_BYTES;

/** Validates Storage metadata before downloading bytes into Edge Function memory. */
export function validatePhantomEvidenceStoredSize(value: unknown): number {
  const size = typeof value === "number"
    ? value
    : typeof value === "string" && /^\\d+$/.test(value)
      ? Number(value)
      : Number.NaN;
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_BYTES) {
    throw new Error("Tamanho do objeto armazenado inválido.");
  }
  return size;
}
const TYPES = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "text/plain": "txt",
  "application/json": "json",
} as const;

export type PhantomEvidenceMediaType = keyof typeof TYPES;
export type PhantomEvidenceUploadDescriptor = Readonly<{
  fileName: string;
  contentType: PhantomEvidenceMediaType;
  sizeBytes: number;
}>;

export function validatePhantomEvidenceUploadDescriptor(value: unknown): PhantomEvidenceUploadDescriptor {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Metadados do arquivo inválidos.");
  const item = value as Record<string, unknown>;
  if (typeof item.fileName !== "string" || item.fileName.length < 1 || item.fileName.length > 120
    || /[\\/\\\\\u0000-\u001f]/.test(item.fileName) || item.fileName === "." || item.fileName === "..") {
    throw new Error("Nome de arquivo inválido.");
  }
  if (typeof item.contentType !== "string" || !Object.prototype.hasOwnProperty.call(TYPES, item.contentType)) throw new Error("Tipo de arquivo não permitido.");
  const extension = TYPES[item.contentType as PhantomEvidenceMediaType];
  if (!item.fileName.toLowerCase().endsWith(`.${extension}`)
    && !(extension === "jpg" && item.fileName.toLowerCase().endsWith(".jpeg"))) {
    throw new Error("A extensão do arquivo não corresponde ao tipo declarado.");
  }
  try {
    validatePhantomEvidenceStoredSize(item.sizeBytes);
  } catch {
    throw new Error("O arquivo deve ter entre 1 byte e 50 MiB.");
  }
  if (!Number.isSafeInteger(item.sizeBytes) || typeof item.sizeBytes !== "number") {
    throw new Error("O arquivo deve ter entre 1 byte e 50 MiB.");
  }
  return { fileName: item.fileName, contentType: item.contentType as PhantomEvidenceMediaType, sizeBytes: item.sizeBytes as number };
}

export function createPhantomEvidenceObjectPath(tenantId: string, caseId: string, descriptor: PhantomEvidenceUploadDescriptor, objectId = crypto.randomUUID()): string {
  if (!UUID.test(tenantId) || !UUID.test(caseId) || !UUID.test(objectId)) throw new Error("Identificadores de armazenamento inválidos.");
  const validated = validatePhantomEvidenceUploadDescriptor(descriptor);
  const extension = TYPES[validated.contentType];
  return `${tenantId.toLowerCase()}/${caseId.toLowerCase()}/${objectId.toLowerCase()}.${extension}`;
}

export function validatePhantomEvidenceObjectPath(path: unknown, tenantId: string, caseId: string): path is string {
  if (typeof path !== "string" || !UUID.test(tenantId) || !UUID.test(caseId)) return false;
  const prefix = `${tenantId.toLowerCase()}/${caseId.toLowerCase()}/`;
  if (!path.startsWith(prefix)) return false;
  const tail = path.slice(prefix.length);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:pdf|png|jpg|webp|txt|json)$/i.test(tail);
}

export function verifyPhantomEvidenceBytes(bytes: Uint8Array, contentType: PhantomEvidenceMediaType): void {
  if (!Object.prototype.hasOwnProperty.call(TYPES, contentType)) throw new Error("Tipo de arquivo não permitido.");
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > MAX_BYTES) {
    throw new Error("Tamanho do objeto armazenado inválido.");
  }
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  if (contentType === "application/pdf" && !new TextDecoder().decode(bytes.slice(0, 5)).startsWith("%PDF-")) throw new Error("Assinatura PDF inválida.");
  if (contentType === "image/png" && !starts(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a)) throw new Error("Assinatura PNG inválida.");
  if (contentType === "image/jpeg" && !starts(0xff,0xd8,0xff)) throw new Error("Assinatura JPEG inválida.");
  if (contentType === "image/webp" && !(starts(0x52,0x49,0x46,0x46) && new TextDecoder().decode(bytes.slice(8,12)) === "WEBP")) throw new Error("Assinatura WebP inválida.");
  if (contentType === "text/plain" || contentType === "application/json") {
    if (bytes.includes(0)) throw new Error("Arquivo de texto contém bytes nulos.");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (contentType === "application/json") JSON.parse(text);
  }
}

export async function phantomEvidenceSha256(bytes: Uint8Array): Promise<string> {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
