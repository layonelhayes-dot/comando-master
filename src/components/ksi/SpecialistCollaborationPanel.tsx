import { useEffect, useMemo, useState } from "react";
import { buildKsiIntelligenceReportWithCollaboration, collaborateWithFixedTeam, listMultiAiHistory, type MultiAiComponent, type MultiAiHistoryEvent, type MultiAiResult } from "@/lib/command-executor";
import { redactSensitiveValues } from "@/lib/secret-redaction";

type Props = { component: MultiAiComponent; onClose: () => void; initialPrompt?: string; initialContext?: string };

const LABELS: Record<MultiAiComponent, string> = {
  stinger: "STINGER",
  "ks-c": "KS-C",
  "ks-bt": "KS-BT",
  "ks-3d": "KS-3D",
  "ks-t": "KS-T",
  "ks-s": "KS-S Sentinel",
  "ks-v": "KS-V Vault",
  "ks-i": "KS-I Intelligence",
  "ks-n": "KS-N Nexus",
  "ks-ts": "KS-Ts Treasury",
  "ks-f": "KS-F Forge",
  "ks-db": "KS-DB Database",
  "ks-m": "KS-M Morse",
  "ks-p": "KS-P Phantom",
};

export function SpecialistCollaborationPanel({ component, onClose }: Props) {
  const [prompt, setPrompt] = useState("");
  const [context, setContext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<MultiAiResult | null>(null);
  const [deterministicSummary, setDeterministicSummary] = useState("");
  const [history, setHistory] = useState<MultiAiHistoryEvent[]>([]);
  const [historyStatus, setHistoryStatus] = useState<"loading" | "saved" | "unavailable">("loading");

  useEffect(() => {
    if (initialPrompt !== undefined) setPrompt(initialPrompt);
    if (initialContext !== undefined) setContext(initialContext);
  }, [component, initialPrompt, initialContext]);

  useEffect(() => {
    let active = true;
    setHistoryStatus("loading");
    void listMultiAiHistory(component, 20).then(response => {
      if (!active) return;
      setHistory(response.events);
      setHistoryStatus(response.persistenceStatus);
    }).catch(() => {
      if (active) setHistoryStatus("unavailable");
    });
    return () => { active = false; };
  }, [component]);
  const label = LABELS[component];
  const successful = useMemo(() => result?.attempts.filter(item => item.status === "succeeded").length ?? 0, [result]);
  const total = result?.team.length ?? 0;

  async function runCollaboration() {
    if (!prompt.trim()) { setError("Descreva a tarefa que a equipe deve analisar."); return; }
    if (prompt.length > 30_000 || context.length > 30_000) { setError("O limite por campo é de 30 mil caracteres."); return; }
    setBusy(true);
    setError("");
    setResult(null);
    setDeterministicSummary("");
    try {
      if (component === "ks-i") {
        const report = await buildKsiIntelligenceReportWithCollaboration(
          500,
          redactSensitiveValues([prompt, context.trim() ? "CONTEXTO ADICIONAL:\n" + context : ""].filter(Boolean).join("\n\n")),
        );
        if (!report.specialist.ok) throw new Error(report.specialist.error);
        setDeterministicSummary(JSON.stringify(report.specialist.data, null, 2).slice(0, 8_000));
        if (!report.collaboration) throw new Error(("collaborationSkippedReason" in report ? report.collaborationSkippedReason : undefined) ?? "A colaboração do KS-I foi bloqueada pelo gate local.");
        setResult(report.collaboration);
      } else {
        const collaboration = await collaborateWithFixedTeam({
          component,
          prompt: redactSensitiveValues(prompt),
          ...(context.trim() ? { context: redactSensitiveValues(context) } : {}),
        });
        setResult(collaboration);
      }
    } catch (reason) {
      setError(reason instanceof Error ? redactSensitiveValues(reason.message) : "Falha ao convocar a equipe fixa.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section role="dialog" aria-modal="true" aria-label={"Colaboração Multi-IA " + label}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-3">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div>
            <div className="text-xs font-bold tracking-[0.16em] text-muted-foreground">EQUIPE FIXA · MULTI-IA</div>
            <h2 className="mt-1 text-lg font-semibold">{label}</h2>
            <p className="text-xs text-muted-foreground">Contribuições independentes, revisão cruzada e divergências explícitas.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="rounded-md border border-border px-3 py-2 text-sm hover:bg-accent disabled:opacity-50">Fechar</button>
        </header>

        <div className="space-y-3 overflow-y-auto p-4">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            Este painel convoca exclusivamente a equipe cadastrada para {label}. É uma consulta colaborativa: não executa comandos, não altera arquivos, não faz deploy e não autoriza operações. Não envie senhas, tokens, dados pessoais ou informações confidenciais desnecessárias.
          </div>
          <label className="block space-y-1">
            <span className="text-sm font-medium">Tarefa para a equipe</span>
            <textarea value={prompt} onChange={event => setPrompt(event.target.value)} rows={4} maxLength={30000}
              placeholder={"Descreva o que " + label + " precisa analisar, planejar ou revisar..."}
              className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm" />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">Contexto adicional (opcional)</span>
            <textarea value={context} onChange={event => setContext(event.target.value)} rows={3} maxLength={30000}
              placeholder="Inclua apenas o contexto necessário, sem credenciais ou segredos."
              className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm" />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={runCollaboration} disabled={busy || !prompt.trim()}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              {busy ? "Convocando equipe..." : "Convocar equipe fixa"}
            </button>
            {result && <span className="text-xs text-muted-foreground">{successful}/{total} membros responderam na primeira rodada.</span>}
          </div>
          {error && <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          <section className="rounded-lg border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Histórico privado de participação</h3>
              <span className="text-xs text-muted-foreground">{historyStatus === "loading" ? "Carregando..." : historyStatus === "saved" ? history.length + " registros" : "Indisponível"}</span>
            </div>
            {historyStatus === "unavailable" && <p className="mt-2 text-xs text-muted-foreground">O histórico ficará disponível após a migration de persistência ser aplicada e validada no Supabase.</p>}
            {historyStatus === "saved" && history.length === 0 && <p className="mt-2 text-xs text-muted-foreground">Nenhuma participação anterior registrada para este componente.</p>}
            {history.length > 0 && <div className="mt-2 space-y-2">
              {history.slice(0, 10).map((event, index) => (
                <div key={event.taskId + event.provider + event.phase + index} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs">
                  <span>{event.provider.toUpperCase()} · {event.phase === "independent" ? "contribuição" : "revisão"}</span>
                  <span>{event.status === "succeeded" ? "Concluído" : "Falhou"} · {event.durationMs} ms</span>
                  <span className="w-full text-muted-foreground">{new Date(event.occurredAt).toLocaleString("pt-BR")}</span>
                </div>
              ))}
            </div>}
            <p className="mt-2 text-[11px] text-muted-foreground">Somente metadados de participação e latência; prompts, respostas e credenciais não são armazenados.</p>
          </section>
          {deterministicSummary && <details className="rounded-lg border border-border p-3">
            <summary className="cursor-pointer text-sm font-semibold">Resultado determinístico local do KS-I</summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words font-sans text-xs">{deterministicSummary}</pre>
          </details>}
          {result && (
            <div className="space-y-4">
              <div className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm">Participação</strong>
                  <span className="text-xs">{result.complete ? "Colaboração completa" : "Colaboração incompleta"}</span>
                </div>
                <p className="mt-2 break-words text-xs text-muted-foreground">Equipe convocada: {result.team.join(", ")}</p>
                <p className="mt-1 text-xs text-muted-foreground">{result.persistenceStatus === "saved" ? "Participação e latência registradas no histórico privado da KSI." : "Histórico de participação indisponível: a colaboração foi concluída, mas os metadados não foram persistidos. Verifique a migration da KSI."}</p>
                <div className="mt-2 space-y-1">
                  {result.attempts.map((attempt, index) => (
                    <div key={attempt.provider + attempt.phase + index} className="flex items-center justify-between gap-2 text-xs">
                      <span>{attempt.provider.toUpperCase()} · {attempt.phase === "independent" ? "contribuição" : "revisão cruzada"}</span>
                      <span className="text-xs text-muted-foreground">{attempt.durationMs} ms</span>
                      <span className={attempt.status === "succeeded" ? "text-emerald-500" : "text-destructive"}>{attempt.status === "succeeded" ? "Concluído" : "Falhou"}</span>
                    </div>
                  ))}
                </div>
              </div>
              {Object.entries(result.contributions).map(([provider, value]) => (
                <article key={"contribution-" + provider} className="rounded-lg border border-border p-3">
                  <h3 className="text-sm font-semibold">Contribuição inicial · {provider.toUpperCase()}</h3>
                  <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm">{value}</pre>
                </article>
              ))}
              {Object.entries(result.reviews).map(([provider, value]) => (
                <article key={"review-" + provider} className="rounded-lg border border-border p-3">
                  <h3 className="text-sm font-semibold">Revisão cruzada · {provider.toUpperCase()}</h3>
                  <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm">{value}</pre>
                </article>
              ))}
              <details className="rounded-lg border border-border p-3">
                <summary className="cursor-pointer text-sm font-semibold">Pacote estruturado para consolidação do STINGER</summary>
                <p className="mt-2 text-xs text-muted-foreground">Este pacote reúne tarefa, contexto, equipe, contribuições, revisões e participação. Ainda não representa uma síntese final do STINGER.</p>
                <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words font-sans text-xs">{result.synthesisInput}</pre>
              </details>
              {!result.complete && <p role="status" className="rounded-md border border-destructive/40 p-3 text-sm">A equipe não concluiu todas as etapas. Não interprete o resultado como consenso nem como revisão completa.</p>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
