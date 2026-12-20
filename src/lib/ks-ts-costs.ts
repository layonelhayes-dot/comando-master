export type KsiUsageEvent = Readonly<{
  taskId: string;
  component: string;
  provider: string;
  phase: "independent" | "peer-review";
  status: "succeeded" | "failed";
  durationMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsdMicros: number | null;
  costStatus: "estimated" | "unconfigured" | "unavailable";
  errorCode: string | null;
  occurredAt: string;
}>;

export type UsdBrlQuote = Readonly<{ rate: number; quotedAt: string }>;

export type KsiUsageSummary = Readonly<{
  eventCount: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsdMicros: number;
  estimatedCostBrlCents: number | null;
  unpricedEvents: number;
  overflow: boolean;
}>;

function safeCount(value: number | null): number {
  return Number.isSafeInteger(value) && (value ?? -1) >= 0 ? value as number : 0;
}

function safeAdd(current: number, value: number): { value: number; overflow: boolean } {
  const next = current + value;
  return Number.isSafeInteger(next)
    ? { value: next, overflow: false }
    : { value: Number.MAX_SAFE_INTEGER, overflow: true };
}

export function usdMicrosToBrlCents(usdMicros: number, usdBrlRate: number): number {
  if (!Number.isSafeInteger(usdMicros) || usdMicros < 0
    || !Number.isFinite(usdBrlRate) || usdBrlRate <= 0 || usdBrlRate > 1_000_000) {
    throw new Error("Invalid USD amount or USD/BRL exchange rate.");
  }
  const cents = Math.round(usdMicros * usdBrlRate / 10_000);
  if (!Number.isSafeInteger(cents)) throw new Error("Converted BRL amount exceeds the safe integer range.");
  return cents;
}

export function summarizeKsiUsage(
  events: readonly KsiUsageEvent[],
  usdBrlRate: number | null,
): KsiUsageSummary {
  let inputTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;
  let estimatedCostUsdMicros = 0;
  let unpricedEvents = 0;
  let overflow = false;

  for (const event of events) {
    const input = safeAdd(inputTokens, safeCount(event.inputTokens));
    const output = safeAdd(outputTokens, safeCount(event.outputTokens));
    const total = safeAdd(totalTokens, safeCount(event.totalTokens));
    const cost = event.costStatus === "estimated" && Number.isSafeInteger(event.estimatedCostUsdMicros)
      && (event.estimatedCostUsdMicros ?? -1) >= 0
      ? safeAdd(estimatedCostUsdMicros, event.estimatedCostUsdMicros as number)
      : { value: estimatedCostUsdMicros, overflow: false };
    inputTokens = input.value;
    outputTokens = output.value;
    totalTokens = total.value;
    estimatedCostUsdMicros = cost.value;
    overflow ||= input.overflow || output.overflow || total.overflow || cost.overflow;
    if (event.costStatus !== "estimated" || event.estimatedCostUsdMicros === null) unpricedEvents++;
  }

  let estimatedCostBrlCents: number | null = null;
  if (usdBrlRate !== null && Number.isFinite(usdBrlRate) && usdBrlRate > 0
    && (events.length === 0 || unpricedEvents < events.length)) {
    try {
      estimatedCostBrlCents = usdMicrosToBrlCents(estimatedCostUsdMicros, usdBrlRate);
    } catch {
      overflow = true;
    }
  }

  return {
    eventCount: events.length,
    inputTokens,
    outputTokens,
    totalTokens,
    estimatedCostUsdMicros,
    estimatedCostBrlCents,
    unpricedEvents,
    overflow,
  };
}

function formatBcbDate(date: Date): string {
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return month + "-" + day + "-" + date.getUTCFullYear();
}

export async function fetchUsdBrlRate(
  fetchImpl: typeof fetch = fetch,
  now = new Date(),
): Promise<UsdBrlQuote | null> {
  if (!Number.isFinite(now.getTime())) return null;
  const start = new Date(now.getTime());
  start.setUTCDate(start.getUTCDate() - 14);
  const url = "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/" +
    "CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)" +
    "?@dataInicial='" + formatBcbDate(start) + "'&@dataFinalCotacao='" + formatBcbDate(now) +
    "'&$top=1&$orderby=dataHoraCotacao%20desc&$format=json";
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object" || !("value" in payload) || !Array.isArray(payload.value)) return null;
    const latest = payload.value[0];
    if (!latest || typeof latest !== "object") return null;
    const rate = (latest as Record<string, unknown>).cotacaoVenda;
    const quotedAt = (latest as Record<string, unknown>).dataHoraCotacao;
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0 || rate > 1_000_000
      || typeof quotedAt !== "string" || !quotedAt.trim() || !Number.isFinite(Date.parse(quotedAt))) return null;
    return { rate, quotedAt };
  } catch {
    return null;
  }
}
