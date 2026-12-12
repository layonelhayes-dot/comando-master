export type PhantomEvidenceAction =
  | "collected" | "hashed" | "transferred" | "analyzed" | "exported" | "sealed" | "accessed";

export type PhantomEvidenceInput = Readonly<{
  eventId: string;
  actorId: string;
  action: PhantomEvidenceAction;
  evidenceRef: string;
  evidenceSha256: string;
  recordedAt: string;
}>;

export type PhantomEvidenceEvent = Readonly<PhantomEvidenceInput & {
  sequence: number;
  caseId: string;
  previousEventHash: string | null;
  eventHash: string;
}>;

export type PhantomEvidenceChain = Readonly<{
  version: 1;
  algorithm: "SHA-256";
  caseId: string;
  entries: readonly PhantomEvidenceEvent[];
}>;

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;
const EVIDENCE_REF = /^(?:evidence|vault):\/\/(?!\.{1,2}(?:\/|$))(?!.*\/\.{1,2}(?:\/|$))[A-Za-z0-9._:/-]{3,240}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const ACTIONS = new Set<PhantomEvidenceAction>([
  "collected", "hashed", "transferred", "analyzed", "exported", "sealed", "accessed",
]);
const MAX_EVENTS = 1_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_TIMESTAMP.test(value)) return false;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day && Number.isFinite(Date.parse(value));
}

function validateInput(value: unknown): value is PhantomEvidenceInput {
  if (!isRecord(value)) return false;
  return typeof value.eventId === "string" && SAFE_ID.test(value.eventId)
    && typeof value.actorId === "string" && SAFE_ID.test(value.actorId)
    && typeof value.action === "string" && ACTIONS.has(value.action as PhantomEvidenceAction)
    && typeof value.evidenceRef === "string" && EVIDENCE_REF.test(value.evidenceRef)
    && typeof value.evidenceSha256 === "string" && SHA256.test(value.evidenceSha256)
    && validTimestamp(value.recordedAt);
}

function validateEvent(value: unknown): value is PhantomEvidenceEvent {
  if (!isRecord(value) || !validateInput(value)) return false;
  const record = value as Record<string, unknown>;
  return typeof record.caseId === "string" && SAFE_ID.test(record.caseId)
    && Number.isSafeInteger(record.sequence) && (record.sequence as number) >= 1
    && (record.previousEventHash === null || (typeof record.previousEventHash === "string" && SHA256.test(record.previousEventHash)))
    && typeof record.eventHash === "string" && SHA256.test(record.eventHash);
}

async function sha256Hex(payload: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto SHA-256 is unavailable in this runtime.");
  const bytes = new TextEncoder().encode(payload);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function canonicalEvent(event: Omit<PhantomEvidenceEvent, "eventHash">): string {
  return JSON.stringify({
    version: 1,
    caseId: event.caseId,
    sequence: event.sequence,
    eventId: event.eventId,
    actorId: event.actorId,
    action: event.action,
    evidenceRef: event.evidenceRef,
    evidenceSha256: event.evidenceSha256,
    recordedAt: event.recordedAt,
    previousEventHash: event.previousEventHash,
  });
}

/**
 * Builds an in-memory SHA-256 event chain from evidence metadata and caller-supplied
 * content hashes. It does not read files, authenticate actors, timestamp externally,
 * or persist/anchor the chain.
 */
export async function buildPhantomEvidenceChain(
  caseId: string,
  inputs: readonly PhantomEvidenceInput[],
): Promise<PhantomEvidenceChain> {
  if (!SAFE_ID.test(caseId)) throw new Error("A valid case id is required.");
  if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > MAX_EVENTS) {
    throw new Error("Evidence events must contain between 1 and 1,000 entries.");
  }
  const seen = new Set<string>();
  let previousEventHash: string | null = null;
  let previousTimestamp = Number.NEGATIVE_INFINITY;
  const entries: PhantomEvidenceEvent[] = [];
  for (let index = 0; index < inputs.length; index += 1) {
    const input = inputs[index];
    if (!validateInput(input)) throw new Error(`Evidence event ${index + 1} is malformed.`);
    if (seen.has(input.eventId)) throw new Error("Evidence event ids must be unique.");
    seen.add(input.eventId);
    const timestamp = Date.parse(input.recordedAt);
    if (timestamp < previousTimestamp) throw new Error("Evidence events must be ordered chronologically.");
    previousTimestamp = timestamp;
    const unsigned = {
      ...input,
      sequence: index + 1,
      caseId,
      previousEventHash,
    };
    const eventHash = await sha256Hex(canonicalEvent(unsigned));
    const event: PhantomEvidenceEvent = Object.freeze({ ...unsigned, eventHash });
    entries.push(event);
    previousEventHash = eventHash;
  }
  return Object.freeze({
    version: 1,
    algorithm: "SHA-256",
    caseId,
    entries: Object.freeze(entries),
  });
}

/**
 * Verifies ordering, event hashes, and hash links. Supply an independently stored
 * expectedRootHash to detect replacement of the entire chain; without that anchor,
 * this only detects inconsistencies within the supplied package.
 */
export async function verifyPhantomEvidenceChain(
  value: unknown,
  expectedRootHash?: string,
) {
  const errors: string[] = [];
  if (!isRecord(value) || value.version !== 1 || value.algorithm !== "SHA-256"
    || typeof value.caseId !== "string" || !SAFE_ID.test(value.caseId)
    || !Array.isArray(value.entries) || value.entries.length < 1 || value.entries.length > MAX_EVENTS) {
    return { valid: false, anchored: false, checked: 0, rootHash: null, errors: ["Evidence chain package is malformed."] };
  }
  const entries = value.entries as unknown[];
  const seen = new Set<string>();
  let previousHash: string | null = null;
  let previousTimestamp = Number.NEGATIVE_INFINITY;
  let checked = 0;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (!validateEvent(entry)
      || entry.caseId !== value.caseId
      || entry.sequence !== index + 1
      || entry.previousEventHash !== previousHash
      || typeof entry.eventHash !== "string" || !SHA256.test(entry.eventHash)
      || seen.has(entry.eventId)) {
      errors.push(`Evidence chain entry ${index + 1} has invalid identity, sequence, scope, or linkage.`);
      break;
    }
    const timestamp = Date.parse(entry.recordedAt);
    if (timestamp < previousTimestamp) {
      errors.push(`Evidence chain entry ${index + 1} breaks chronological ordering.`);
      break;
    }
    previousTimestamp = timestamp;
    seen.add(entry.eventId);
    const unsigned = {
      eventId: entry.eventId,
      actorId: entry.actorId,
      action: entry.action as PhantomEvidenceAction,
      evidenceRef: entry.evidenceRef,
      evidenceSha256: entry.evidenceSha256,
      recordedAt: entry.recordedAt,
      sequence: entry.sequence as number,
      caseId: entry.caseId as string,
      previousEventHash: entry.previousEventHash as string | null,
    };
    const calculated = await sha256Hex(canonicalEvent(unsigned));
    if (calculated !== entry.eventHash) {
      errors.push(`Evidence chain entry ${index + 1} hash verification failed.`);
      break;
    }
    checked += 1;
    previousHash = entry.eventHash;
  }
  const rootHash = checked === entries.length ? previousHash : null;
  const anchored = typeof expectedRootHash === "string" && SHA256.test(expectedRootHash);
  if (expectedRootHash !== undefined && (!anchored || rootHash !== expectedRootHash)) {
    errors.push("Evidence chain root does not match the independently stored anchor.");
  }
  return {
    valid: errors.length === 0 && checked === entries.length,
    anchored: anchored && rootHash === expectedRootHash,
    checked,
    rootHash,
    errors,
  };
}
