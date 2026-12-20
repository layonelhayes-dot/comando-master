import { useEffect, useMemo, useState } from "react";
import { BarChart3, CircleDollarSign, RefreshCw, X } from "lucide-react";
import { listKsiUsageHistory, STINGER_USAGE_EVENT, type KsiUsageUpdate } from "@/lib/command-executor";
import { fetchUsdBrlRate, summarizeKsiUsage, type KsiUsageEvent, type UsdBrlQuote } from "@/lib/ks-ts-costs";

type Props = { open: boolean; onClose: () => void };
const tokens = (value: number) => value.toLocaleString("pt-BR");
const usd = (micros: number) => (micros / 1_000_000).toLocaleString("en-US", { style: "currency", currency: "USD" });
const brl = (cents: number | null) => cents === null ? "Indisponível" : (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const monthStart = () => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1).toISOString(); };

export function KsTsCostMonitor({ open, onClose }: Props) {
  const [activeUsage, setActiveUsage] = useState<KsiUsageUpdate | null>(null);
  const [monthlyEvents, setMonthlyEvents] = useState<KsiUsageEvent[]>([]);
  const [quote, setQuote] = useState<UsdBrlQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [historyTruncated, setHistoryTruncated] = useState(false);
  const [quoteLoading, setQuoteLoading] = useState(false);

  const refreshQuote = async () => {
    setQuoteLoading(true);
    setQuote(await fetchUsdBrlRate());
    setQuoteLoading(false);
  };
  const refreshHistory = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const result = await listKsiUsageHistory(monthStart());
      if (result.persistenceStatus !== "saved") throw new Error("O histórico financeiro não está disponível no momento.");
      setMonthlyEvents(result.events);
      setHistoryTruncated(result.truncated === true);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Não foi possível carregar o histórico de consumo.");
    } finally { setLoading(false); }
  };

  useEffect(() => { void refreshQuote(); }, []);
  useEffect(() => {
    if (open) { void refreshHistory(); void refreshQuote(); }
  }, [open]);
  useEffect(() => {
    const handleUsage = (event: Event) => {
      const update = (event as CustomEvent<KsiUsageUpdate>).detail;
      if (update && typeof update.taskId === "string" && Array.isArray(update.events)) setActiveUsage(update);
    };
    window.addEventListener(STINGER_USAGE_EVENT, handleUsage);
    return () => window.removeEventListener(STINGER_USAGE_EVENT, handleUsage);
  }, []);
  useEffect(() => {
    if (!activeUsage || activeUsage.status === "running") return;
    const timer = window.setTimeout(() => setActiveUsage(null), 8_000);
    return () => window.clearTimeout(timer);
  }, [activeUsage?.taskId, activeUsage?.status]);

  const activeSummary = useMemo(() => summarizeKsiUsage(activeUsage?.events ?? [], quote?.rate ?? null), [activeUsage, quote]);
  const monthSummary = useMemo(() => summarizeKsiUsage(monthlyEvents, quote?.rate ?? null), [monthlyEvents, quote]);
  const recentEvents = monthlyEvents.slice(0, 30);
  const monthUsdLabel = monthSummary.eventCount > 0 && monthSummary.unpricedEvents === monthSummary.eventCount
    ? "Tarifa pendente"
    : usd(monthSummary.estimatedCostUsdMicros);
  const quoteLabel = quote
    ? "US$ 1 = " + quote.rate.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + " BRL"
    : "Cotação PTAX indisponível";

  return (
    <>
      {activeUsage && (
        <aside className="fixed right-3 top-[76px] z-[70] w-[min(290px,calc(100vw-24px))] rounded-xl border border-border bg-background/95 p-3 shadow-2xl backdrop-blur" aria-live="polite" aria-label="Consumo de IA acompanhado pelo KS-Ts">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold tracking-wide"><CircleDollarSign size={15} className="text-emerald-500"/>KS-Ts</div>
            <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <span className={activeUsage.status === "running" ? "h-2 w-2 animate-pulse rounded-full bg-emerald-500" : "h-2 w-2 rounded-full bg-muted-foreground"}/>
              {activeUsage.status === "running" ? "ACOMPANHANDO" : activeUsage.status === "completed" ? "CONCLUÍDO" : "INTERROMPIDO"}
            </span>
          </div>
          <div className="text-xl font-semibold tabular-nums">Tokens: {activeSummary.totalTokens ? tokens(activeSummary.totalTokens) : "aguardando"}</div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-muted/70 p-2"><div className="text-muted-foreground">Dólar</div><div className="mt-1 font-semibold tabular-nums">{activeSummary.eventCount === 0 ? "Aguardando" : activeSummary.unpricedEvents === activeSummary.eventCount ? "Tarifa pendente" : usd(activeSummary.estimatedCostUsdMicros)}</div></div>
            <div className="rounded-lg bg-muted/70 p-2"><div className="text-muted-foreground">Em reais</div><div className="mt-1 font-semibold tabular-nums">{activeSummary.eventCount === 0 ? "Aguardando" : brl(activeSummary.estimatedCostBrlCents)}</div></div>
          </div>
          {activeSummary.unpricedEvents > 0 && <p className="mt-2 text-[10px] leading-4 text-amber-600">{activeSummary.unpricedEvents} chamada(s) sem tarifa configurada. Tokens continuam contabilizados.</p>}
        </aside>
      )}

      {open && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 p-3" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="ks-ts-cost-title" className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
            <header className="flex items-center justify-between border-b border-border px-4 py-3">
              <div><div className="flex items-center gap-2 text-sm font-bold"><BarChart3 size={17}/><span id="ks-ts-cost-title">KS-Ts · Custos de IA</span></div><p className="mt-1 text-xs text-muted-foreground">Consumo registrado neste mês</p></div>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => { void refreshHistory(); void refreshQuote(); }} disabled={loading || quoteLoading} className="rounded-lg p-2 hover:bg-muted disabled:opacity-50" aria-label="Atualizar custos"><RefreshCw size={17} className={loading || quoteLoading ? "animate-spin" : ""}/></button>
                <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-muted" aria-label="Fechar KS-Ts"><X size={18}/></button>
              </div>
            </header>
            <div className="overflow-y-auto p-4">
              {loadError && <p className="mb-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{loadError}</p>}
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                <div className="rounded-xl border border-border p-3"><div className="text-xs text-muted-foreground">Tokens utilizados</div><div className="mt-2 text-lg font-semibold tabular-nums">{tokens(monthSummary.totalTokens)}</div></div>
                <div className="rounded-xl border border-border p-3"><div className="text-xs text-muted-foreground">Custo estimado USD</div><div className="mt-2 text-lg font-semibold tabular-nums">{monthUsdLabel}</div></div>
                <div className="rounded-xl border border-border p-3"><div className="text-xs text-muted-foreground">Custo estimado BRL</div><div className="mt-2 text-lg font-semibold tabular-nums">{brl(monthSummary.estimatedCostBrlCents)}</div></div>
                <div className="rounded-xl border border-border p-3"><div className="text-xs text-muted-foreground">Registros de uso</div><div className="mt-2 text-lg font-semibold tabular-nums">{tokens(monthSummary.eventCount)}</div></div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs"><span>{quoteLabel}</span><span className="text-muted-foreground">{quote ? "PTAX · " + new Date(quote.quotedAt).toLocaleString("pt-BR") : "A conversão em reais ficará indisponível sem cotação."}</span></div>
              {monthSummary.unpricedEvents > 0 && <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-5 text-amber-700">{monthSummary.unpricedEvents} chamada(s) possuem contagem de tokens, mas não possuem tarifa configurada para o modelo. O total financeiro é parcial e não representa a fatura final do provedor.</p>}
              {historyTruncated && <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-5 text-amber-700">O histórico atingiu o limite de 1.000 registros consultados. O total mensal pode estar incompleto; amplie a consulta antes de usar este valor para conferência financeira.</p>}
              {monthSummary.overflow && <p className="mt-3 rounded-lg border border-destructive/40 p-3 text-xs text-destructive">O volume acumulado excedeu o limite numérico seguro. Confira os registros antes de usar este total.</p>}
              <div className="mt-5 flex items-center justify-between"><h3 className="text-sm font-semibold">Detalhamento por registro</h3><span className="text-xs text-muted-foreground">{loading ? "Atualizando..." : recentEvents.length + " registro(s) exibidos"}</span></div>
              {recentEvents.length === 0 && !loading && !loadError && <div className="mt-3 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Nenhum consumo de colaboração IA registrado neste mês.</div>}
              <div className="mt-3 space-y-2">
                {recentEvents.map((item, index) => <article key={item.taskId + ":" + item.provider + ":" + item.phase + ":" + index} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3 text-xs">
                  <div className="min-w-0"><div className="font-semibold">{item.provider.toUpperCase()} · {item.phase === "independent" ? "Análise" : "Revisão"}</div><div className="mt-1 text-muted-foreground">{item.component} · {new Date(item.occurredAt).toLocaleString("pt-BR")}</div><div className="mt-1 text-muted-foreground">Entrada {tokens(item.inputTokens ?? 0)} · Saída {tokens(item.outputTokens ?? 0)}</div></div>
                  <div className="text-right"><div className="font-semibold tabular-nums">{tokens(item.totalTokens ?? 0)} tokens</div><div className="mt-1 text-muted-foreground">{item.costStatus === "estimated" && item.estimatedCostUsdMicros !== null ? usd(item.estimatedCostUsdMicros) : "Tarifa não configurada"}</div></div>
                </article>)}
              </div>
              <p className="mt-4 text-[11px] leading-5 text-muted-foreground">Os tokens vêm do uso informado pelos provedores. Os valores em dólar dependem das tarifas configuradas na KSI. A conversão usa a cotação de venda PTAX mais recente do Banco Central. Estimativas não substituem a fatura, impostos, IOF ou eventuais taxas do provedor.</p>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
