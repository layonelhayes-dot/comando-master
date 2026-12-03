import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Activity, ArrowLeft, CheckCircle2, AlertTriangle, XCircle, RefreshCw } from "lucide-react";
import { runKsiDiagnostics, type KsiDiagnosticReport } from "@/lib/ksi-c";

export const Route = createFileRoute("/ksic-diagnostics")({ component: KsiDiagnosticsPage });

function KsiDiagnosticsPage() {
  const [report, setReport] = useState<KsiDiagnosticReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      setReport(await runKsiDiagnostics());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível executar os diagnósticos.");
    } finally {
      setBusy(false);
    }
  };

  const iconFor = (status: string) => {
    if (status === "passed") return <CheckCircle2 className="text-emerald-400" />;
    if (status === "warning") return <AlertTriangle className="text-amber-400" />;
    if (status === "failed") return <XCircle className="text-red-400" />;
    return <Activity className="text-muted-foreground" />;
  };

  return (
    <main className="min-h-screen bg-[#050a07] px-4 py-8 text-white">
      <div className="mx-auto max-w-3xl space-y-6">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-emerald-300 hover:text-emerald-200">
          <ArrowLeft size={16} /> Voltar ao KSI
        </Link>
        <header className="space-y-2">
          <p className="text-xs font-semibold tracking-[0.28em] text-emerald-400">KSI · FERRAMENTA INTERNA</p>
          <h1 className="text-3xl font-bold tracking-wide">KSIC Diagnostics</h1>
          <p className="text-sm text-emerald-100/65">Verificações somente de leitura do runtime, host Android e conectividade.</p>
        </header>
        <section className="rounded-2xl border border-emerald-500/25 bg-emerald-950/20 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">Diagnóstico do ambiente</h2>
              <p className="mt-1 text-xs text-emerald-100/60">Não solicita permissões de hardware nem altera dados.</p>
            </div>
            <button onClick={() => void run()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-bold text-black disabled:opacity-50">
              <RefreshCw size={15} className={busy ? "animate-spin" : ""} />
              {busy ? "VERIFICANDO..." : "EXECUTAR TESTES"}
            </button>
          </div>
          {error && <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
          {report && (
            <div className="mt-5 space-y-3">
              <div className="text-xs text-emerald-100/60">Relatório gerado em {new Date(report.generatedAt).toLocaleString("pt-BR")}</div>
              {report.checks.map(check => (
                <div key={check.id} className="flex items-start gap-3 rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="mt-0.5">{iconFor(check.status)}</div>
                  <div className="min-w-0">
                    <div className="font-medium">{check.label}</div>
                    <p className="mt-1 break-words text-sm text-emerald-100/65">{check.detail}</p>
                  </div>
                  <span className="ml-auto text-[10px] uppercase tracking-wider text-emerald-100/50">{check.status}</span>
                </div>
              ))}
              <details className="rounded-lg border border-white/10 p-3">
                <summary className="cursor-pointer text-sm text-emerald-200">Detalhes técnicos</summary>
                <pre className="mt-3 overflow-auto whitespace-pre-wrap break-all text-xs text-emerald-100/60">{JSON.stringify(report.runtime, null, 2)}</pre>
              </details>
            </div>
          )}
        </section>
        <p className="text-xs text-white/40">Os testes de câmera, notificações, sensores e armazenamento físico serão adicionados como ações explícitas após a migração das APIs nativas.</p>
      </div>
    </main>
  );
}
