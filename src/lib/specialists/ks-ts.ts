export type TreasuryKind = "revenue" | "expense";
export type TreasuryEntry = Readonly<{
  id: string; kind: TreasuryKind; amountCents: number; currency: string; occurredAt: string; description?: string;
}>;

const MAX_ENTRIES = 10_000;
const MAX_ID = 128;
const MAX_DESCRIPTION = 500;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isValidTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const datePart = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return false;
  const calendarDate = new Date(`${datePart}T00:00:00.000Z`);
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== datePart) return false;
  if (value.length === 10) return true;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
  return Number.isFinite(Date.parse(value));
}

function normalizeEntry(value: unknown): { entry?: TreasuryEntry; error?: string } {
  if (!isRecord(value)) return { error: "Treasury entry must be an object." };
  const id = typeof value.id === "string" ? value.id.trim() : "";
  if (!id || id.length > MAX_ID) return { error: "Treasury entry id is required and must be at most 128 characters." };
  if (value.kind !== "revenue" && value.kind !== "expense") return { error: `Invalid kind for entry ${id}.` };
  if (!Number.isSafeInteger(value.amountCents) || (value.amountCents as number) < 0) {
    return { error: `Invalid amount for entry ${id}; expected non-negative safe integer cents.` };
  }
  if (typeof value.currency !== "string" || !/^[A-Z]{3}$/.test(value.currency)) {
    return { error: `Invalid currency for entry ${id}.` };
  }
  if (!isValidTimestamp(value.occurredAt)) {
    return { error: `Invalid date for entry ${id}.` };
  }
  if (value.description !== undefined
    && (typeof value.description !== "string" || value.description.length > MAX_DESCRIPTION)) {
    return { error: `Invalid description for entry ${id}.` };
  }
  return {
    entry: {
      id, kind: value.kind, amountCents: value.amountCents as number,
      currency: value.currency, occurredAt: value.occurredAt,
      ...(typeof value.description === "string" ? { description: value.description } : {}),
    },
  };
}

export function createTreasuryEntry(input: TreasuryEntry): TreasuryEntry {
  const normalized = normalizeEntry(input);
  if (!normalized.entry) throw new Error(normalized.error ?? "Treasury entry is invalid.");
  return normalized.entry;
}

export function summarizeTreasury(entries: readonly TreasuryEntry[]) {
  const errors: string[] = [];
  if (!Array.isArray(entries)) {
    return { currency: "BRL", revenueCents: 0, expenseCents: 0, balanceCents: 0, entryCount: 0, errors: ["Treasury entries must be an array."] };
  }
  if (entries.length > MAX_ENTRIES) errors.push(`Treasury batch exceeds ${MAX_ENTRIES} entries.`);
  const normalized: TreasuryEntry[] = [];
  const ids = new Set<string>();
  entries.slice(0, MAX_ENTRIES).forEach((raw, index) => {
    const result = normalizeEntry(raw);
    if (!result.entry) {
      errors.push(`Entry ${index + 1}: ${result.error}`);
      return;
    }
    if (ids.has(result.entry.id)) {
      errors.push(`Duplicate treasury entry id: ${result.entry.id}`);
      return;
    }
    ids.add(result.entry.id);
    normalized.push(result.entry);
  });

  const currencies = [...new Set(normalized.map((entry) => entry.currency))].sort();
  const mixedCurrencies = currencies.length > 1;
  if (mixedCurrencies) errors.push("Mixed currencies cannot be totalled without an explicit exchange rate.");

  const totals = new Map(currencies.map(currency => [currency, { currency, revenueCents: 0, expenseCents: 0 }]));
  for (const entry of normalized) {
    const total = totals.get(entry.currency);
    if (!total) continue;
    const next = entry.kind === "revenue" ? total.revenueCents + entry.amountCents : total.expenseCents + entry.amountCents;
    if (!Number.isSafeInteger(next)) {
      errors.push(`Aggregate amount exceeds safe integer range for ${entry.currency} entry ${entry.id}.`);
      continue;
    }
    if (entry.kind === "revenue") total.revenueCents = next;
    else total.expenseCents = next;
  }

  const byCurrency = [...totals.values()].map(total => ({
    ...total,
    balanceCents: total.revenueCents - total.expenseCents,
  }));
  const currency = mixedCurrencies ? "MIXED" : currencies[0] ?? "BRL";
  const primary = byCurrency[0];
  const revenueCents = mixedCurrencies ? 0 : primary?.revenueCents ?? 0;
  const expenseCents = mixedCurrencies ? 0 : primary?.expenseCents ?? 0;
  return {
    currency, revenueCents, expenseCents, balanceCents: revenueCents - expenseCents,
    byCurrency,
    entryCount: normalized.length, errors,
  };
}

export function evaluateBudgetThreshold(input: { spentCents: number; limitCents: number; warningPercent?: number }) {
  if (!isRecord(input)) throw new Error("Budget threshold inputs are invalid.");
  const warningPercent = input.warningPercent === undefined ? 80 : input.warningPercent;
  if (!Number.isSafeInteger(input.spentCents) || (input.spentCents as number) < 0
    || !Number.isSafeInteger(input.limitCents) || (input.limitCents as number) < 0
    || typeof warningPercent !== "number" || !Number.isFinite(warningPercent)
    || warningPercent < 0 || warningPercent > 100) {
    throw new Error("Budget threshold inputs are invalid.");
  }
  const spentCents = input.spentCents as number, limitCents = input.limitCents as number;
  const status = limitCents === 0
    ? spentCents > 0 ? "exceeded" : "ok"
    : spentCents >= limitCents ? "exceeded"
    : spentCents / limitCents * 100 >= warningPercent ? "warning" : "ok";
  const usagePercent = limitCents > 0 ? spentCents / limitCents * 100 : spentCents > 0 ? 100 : 0;
  return { status, spentCents, limitCents, remainingCents: limitCents - spentCents, usagePercent };
}
