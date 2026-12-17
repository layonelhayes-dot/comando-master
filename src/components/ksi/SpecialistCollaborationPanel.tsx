import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { buildKsiIntelligenceReportWithCollaboration, collaborateWithFixedTeam, listMultiAiHistory, type MultiAiComponent, type MultiAiHistoryEvent, type MultiAiResult } from "@/lib/command-executor";
import { redactSensitiveValues } from "@/lib/secret-redaction";
import { invokeSpecialistTaskWithCollaboration } from "@/lib/specialists/collaboration";
import { listSpecialistRuntimeOperations } from "@/lib/specialists/runtime";
import type { SpecialistId, SpecialistPermission } from "@/lib/specialists/contracts";
import { DEFAULT_COMPONENT_TEAMS, type AiProviderId } from "@/lib/specialists/multi-ai-teams";
import { MultiAiTeamSelector } from "@/components/ksi/MultiAiTeamSelector";

type Props = {
  component: MultiAiComponent;
  onClose: () => void;
  initialPrompt?: string;
  initialContext?: string;
  initialTeam?: readonly AiProviderId[];
  initialStingerTeam?: readonly AiProviderId[];
  onTeamChange?: (team: AiProviderId[]) => void;
  onStingerTeamChange?: (team: AiProviderId[]) => void;
};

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
  "ks-p": "KS-P Phantom",
};

function formatUsdMicros(value: number | null | undefined) {
  return value == null ? "custo não configurado" : "US$ " + (value / 1_000_000).toFixed(6);
}

const RUNTIME_COMPONENTS: Partial<Record<MultiAiComponent, SpecialistId>> = {
  "ks-c": "ks-c",
  "ks-bt": "ks-bt",
  "ks-t": "ks-t",
  "ks-3d": "ks-3d",
  "ks-s": "ks-s",
  "ks-v": "ks-v",
  "ks-n": "ks-n",
  "ks-ts": "ks-ts",
  "ks-p": "ks-p",
};

export function SpecialistCollaborationPanel({ component, onClose, initialPrompt, initialContext, initialTeam, initialStingerTeam, onTeamChange, onStingerTeamChange }: Props) {
  const [prompt, setPrompt] = useState("");
  const [context, setContext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<MultiAiResult | null>(null);
  const [deterministicSummary, setDeterministicSummary] = useState("");
  const [history, setHistory] = useState<MultiAiHistoryEvent[]>([]);
  const [historyStatus, setHistoryStatus] = useState<"loading" | "saved" | "unavailable">("loading");
  const [runtimeOperation, setRuntimeOperation] = useState("");
  const [runtimeInput, setRuntimeInput] = useState("{}");
  const [grantedPermissions, setGrantedPermissions] = useState<SpecialistPermission[]>([]);
  const [runtimeBusy, setRuntimeBusy] = useState(false);
  const [synthesisBusy, setSynthesisBusy] = useState(false);
  const [stingerSynthesis, setStingerSynthesis] = useState<MultiAiResult | null>(null);
  const runtimeComponent = RUNTIME_COMPONENTS[component];
  const selectedTeam = initialTeam ?? DEFAULT_COMPONENT_TEAMS[component];
  const selectedStingerTeam = initialStingerTeam ?? DEFAULT_COMPONENT_TEAMS.stinger;
  const runtimeOperations = useMemo(
    () => runtimeComponent ? listSpecialistRuntimeOperations(runtimeComponent) : [],
    [runtimeComponent],
  );
  const selectedRuntimeOperation = runtimeOperations.find(item => item.operation === runtimeOperation);

  useEffect(() => {
    setRuntimeOperation(runtimeOperations[0]?.operation ?? "");
    setRuntimeInput("{}");
    setGrantedPermissions([]);
  }, [component, runtimeOperations]);

  useEffect(() => {
    setGrantedPermissions([]);
  }, [runtimeOperation]);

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
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy && !runtimeBusy && !synthesisBusy) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [busy, runtimeBusy, synthesisBusy, onClose]);
  const label = LABELS[component];
  const successful = useMemo(() => result?.attempts.filter(item => item.status === "succeeded").length ?? 0, [result]);
  const total = result?.team.length ?? 0;

  async function runDeterministicTaskWithTeam() {
    if (!runtimeComponent || !selectedRuntimeOperation) {
      setError("Este componente não possui uma operação local registrada no runtime.");
      return;
    }
    if (!prompt.trim()) {
      setError("Descreva o objetivo da revisão Multi-IA.");
      return;
    }
    const missing = selectedRuntimeOperation.requiredPermissions.filter(permission => !grantedPermissions.includes(permission));
    if (missing.length) {
      setError("Autorize explicitamente as permissões desta execução: " + missing.join(", "));
      return;
    }
    let parsedInput: unknown;
    try {
      parsedInput = JSON.parse(runtimeInput);
    } catch {
      setError("A entrada da operação precisa ser um JSON válido.");
      return;
    }
    setRuntimeBusy(true);
    setError("");
    setResult(null);
    setDeterministicSummary("");
    try {
      const task = await invokeSpecialistTaskWithCollaboration({
        runtimeRequest: {
          requestId: "ksi-" + Date.now() + "-" + Math.random().toString(36).slice(2, 12),
          component: runtimeComponent,
          operation: runtimeOperation,
          input: parsedInput,
          grantedPermissions,
        },
        prompt: redactSensitiveValues(prompt),
        ...(context.trim() ? { context: redactSensitiveValues(context) } : {}),
        team: [...selectedTeam],
      });
      if (!task.specialist.ok) throw new Error(task.specialist.error);
      setDeterministicSummary(JSON.stringify(task.specialist.data, null, 2).slice(0, 12_000));
      if (!task.collaboration) throw new Error(task.collaborationSkippedReason ?? "A equipe fixa não foi convocada.");
      setResult(task.collaboration);
    } catch (reason) {
      setError(reason instanceof Error ? redactSensitiveValues(reason.message) : "A operação local ou a colaboração Multi-IA falhou.");
    } finally {
      setRuntimeBusy(false);
    }
  }

  async function runStingerSynthesis() {
    if (!result) return;
    if (!result.complete) {
      setError("A consolidação final exige uma colaboração completa; resolva primeiro as falhas de participação.");
      return;
    }
    setSynthesisBusy(true);
    setError("");
    setStingerSynthesis(null);
    try {
      const synthesis = await collaborateWithFixedTeam({
        component: "stinger",
        prompt: "Atue como STINGER, executor e consolidador central da KSI. Produza uma síntese final objetiva da colaboração recebida: decisão recomendada, fatos sustentados, pontos de concordância, divergências não resolvidas, riscos, lacunas de evidência e próximos passos. Não invente consenso, não trate saída de IA como autorização e não execute nenhuma operação. Se houver incerteza, declare-a explicitamente.",
        context: result.synthesisInput,
        team: [...selectedStingerTeam],
      });
      setStingerSynthesis(synthesis);
    } catch (reason) {
      setError(reason instanceof Error ? redactSensitiveValues(reason.message) : "STINGER não conseguiu concluir a etapa de consolidação.");
    } finally {
      setSynthesisBusy(false);
    }
  }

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
          [...selectedTeam],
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
          team: [...selectedTeam],
        });
        setResult(collaboration);
      }
    } catch (reason) {
      setError(reason instanceof Error ? redactSensitiveValues(reason.message) : "Falha ao convocar a equipe fixa.");
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <section role="dialog" aria-modal="true" aria-label={"Colaboração Multi-IA " + label}
      className="ksi-multi-ai-overlay fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-3">
      <div className="ksi-multi-ai-dialog flex flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div>
            <div className="text-xs font-bold tracking-[0.16em] text-muted-foreground">EQUIPE SELECIONADA · MULTI-IA</div>
            <h2 className="mt-1 text-lg font-semibold">{label}</h2>
            <p className="text-xs text-muted-foreground">Contribuições independentes, revisão cruzada e divergências explícitas.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy || runtimeBusy || synthesisBusy} className="rounded-md border border-border px-3 py-2 text-sm hover:bg-accent disabled:opacity-50">Fechar</button>
        </header>

        <div className="ksi-multi-ai-content space-y-3 overflow-y-auto p-4">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            Este painel convoca os modelos selecionados para {label}. Cada modelo selecionado é obrigatório; indisponibilidades aparecem como falhas e não são substituídas. A consulta não executa comandos de sistema, não altera arquivos, não faz deploy e não autoriza operações; as operações locais disponíveis são determinísticas e sem efeitos externos. Não envie credenciais ou dados confidenciais desnecessários.
          </div>
          <MultiAiTeamSelector
            team={selectedTeam}
            onChange={team => onTeamChange?.(team)}
            label={"Modelos obrigatórios · " + label}
            disabled={busy || runtimeBusy || synthesisBusy}
          />
          {component !== "stinger" && (
            <MultiAiTeamSelector
              team={selectedStingerTeam}
              onChange={team => onStingerTeamChange?.(team)}
              label="Modelos obrigatórios · síntese STINGER"
              disabled={busy || runtimeBusy || synthesisBusy}
            />
          )}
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
          {runtimeOperations.length > 0 && runtimeComponent && (
            <section className="space-y-3 rounded-lg border border-border p-3">
              <div>
                <h3 className="text-sm font-semibold">Operação determinística + revisão Multi-IA</h3>
                <p className="mt-1 text-xs text-muted-foreground">Executa primeiro uma operação local registrada no runtime. Só se ela for aprovada, convoca a equipe selecionada deste componente para revisar o resultado. Nenhuma resposta externa autoriza efeitos colaterais.</p>
              </div>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Operação local</span>
                <select value={runtimeOperation} onChange={event => setRuntimeOperation(event.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                  {runtimeOperations.map(item => <option key={item.operation} value={item.operation}>{item.operation}</option>)}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Entrada JSON da operação</span>
                <textarea value={runtimeInput} onChange={event => setRuntimeInput(event.target.value)} rows={5} maxLength={30000}
                  spellCheck={false} className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 font-mono text-xs" />
              </label>
              {selectedRuntimeOperation?.requiredPermissions.length ? (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Autorizações explícitas para esta execução</legend>
                  {selectedRuntimeOperation.requiredPermissions.map(permission => (
                    <label key={permission} className="flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={grantedPermissions.includes(permission)}
                        onChange={event => setGrantedPermissions(current => event.target.checked
                          ? [...new Set([...current, permission])]
                          : current.filter(item => item !== permission))} />
                      {permission}
                    </label>
                  ))}
                </fieldset>
              ) : null}
              <button type="button" onClick={runDeterministicTaskWithTeam} disabled={runtimeBusy || busy || !prompt.trim()}
                className="rounded-md border border-primary px-4 py-2 text-sm font-semibold hover:bg-accent disabled:opacity-50">
                {runtimeBusy ? "Executando operação local e convocando equipe..." : "Executar operação local + revisão da equipe"}
              </button>
            </section>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={runCollaboration} disabled={busy || !prompt.trim()}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              {busy ? "Convocando equipe..." : "Convocar equipe selecionada"}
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
                  {event.status === "failed" && event.errorCode && <span className="w-full text-destructive">{event.errorCode}</span>}
                  <span className="w-full text-muted-foreground">{event.totalTokens == null ? "tokens indisponíveis" : event.totalTokens.toLocaleString("pt-BR") + " tokens"} · {formatUsdMicros(event.estimatedCostUsdMicros)} ({event.costStatus})</span>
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
                      {attempt.usage && <span className="text-[11px] text-muted-foreground">{attempt.usage.totalTokens.toLocaleString("pt-BR")} tokens · {formatUsdMicros(attempt.usage.estimatedCostUsdMicros)} ({attempt.usage.costStatus ?? "unconfigured"})</span>}
                      <span className={attempt.status === "succeeded" ? "text-emerald-500" : "text-destructive"}>{attempt.status === "succeeded" ? "Concluído" : "Falhou"}</span>
                      {attempt.status === "failed" && attempt.errorCode && <span className="text-[11px] text-destructive">{attempt.errorCode}</span>}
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
              {result.complete && <section className="space-y-2 rounded-lg border border-primary/40 p-3">
                <h3 className="text-sm font-semibold">Consolidação final pelo STINGER</h3>
                <p className="text-xs text-muted-foreground">Etapa adicional: convoca a equipe fixa do STINGER (ChatGPT, Gemini, Claude, Nemotron e DeepSeek) para consolidar contribuições e divergências. Pode gerar consumo adicional de API e exige o consentimento de custo configurado.</p>
                <button type="button" onClick={runStingerSynthesis} disabled={synthesisBusy || busy || runtimeBusy}
                  className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                  {synthesisBusy ? "STINGER consolidando..." : "Consolidar resultado com STINGER"}
                </button>
                {stingerSynthesis && <div className="space-y-3 border-t border-border pt-3">
                  <p className="text-xs font-semibold">{stingerSynthesis.complete ? "Equipe STINGER completa" : "Consolidação incompleta"} · {stingerSynthesis.team.join(", ")}</p>
                  {Object.entries(stingerSynthesis.contributions).map(([provider, value]) => <article key={"stinger-synthesis-"+provider}>
                    <h4 className="text-xs font-semibold">{provider.toUpperCase()} · síntese independente</h4>
                    <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-xs">{value}</pre>
                  </article>)}
                  {Object.entries(stingerSynthesis.reviews).map(([provider, value]) => <article key={"stinger-review-"+provider}>
                    <h4 className="text-xs font-semibold">{provider.toUpperCase()} · revisão final</h4>
                    <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-xs">{value}</pre>
                  </article>)}
                  {!stingerSynthesis.complete && <p role="status" className="text-xs text-destructive">A consolidação do STINGER está incompleta; não a trate como resultado final validado.</p>}
                </div>}
              </section>}
              {!result.complete && <p role="status" className="rounded-md border border-destructive/40 p-3 text-sm">A equipe não concluiu todas as etapas. Não interprete o resultado como consenso nem como revisão completa.</p>}
            </div>
          )}
        </div>
      </div>
    </section>,
    document.body,
  );
}
