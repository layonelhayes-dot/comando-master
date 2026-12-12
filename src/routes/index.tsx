import { useEffect, useRef, useState } from "react";
import { analyzeProjectIdea, executeProjectChanges, listDailyAuditAlerts } from "@/lib/command-executor";
import { createFileRoute } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { AlertsPanel } from "@/components/ksi/AlertsPanel";
import { ChatHistory } from "@/components/ksi/ChatHistory";
import { Composer } from "@/components/ksi/Composer";
import { KsiHeader } from "@/components/ksi/KsiHeader";
import { KsiDrawer, KsiSidebar } from "@/components/ksi/KsiNav";
import { ModuleNetwork } from "@/components/ksi/ModuleNetwork";
import { ModulePanel } from "@/components/ksi/ModulePanel";
import { ProjectSelector } from "@/components/ksi/ProjectSelector";
import { SettingsDialog } from "@/components/ksi/SettingsDialog";
import { KSI_MODULES } from "@/components/ksi/modules";
import type { AuditAlert, Message, Mode, SystemStatus, View } from "@/components/ksi/types";
import { useViewportHeight } from "@/components/ksi/use-viewport-height";
import { cn } from "@/lib/utils";

const DESCRIPTION = "Central de comando da KSI para conversar, analisar, aprovar e executar alterações em repositórios.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "KSI — Kinetic Solutions Interface" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "KSI — Kinetic Solutions Interface" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const projects = [
  "comando-master", "Controle", "molde-master", "pdv-loja-paqueta",
] as const;
type Project = (typeof projects)[number];

function Index() {
  const shellRef = useRef<HTMLDivElement>(null);
  useViewportHeight(shellRef);

  const [mode, setMode] = useState<Mode>("Criar");
  const [projectOpen, setProjectOpen] = useState(false);
  const [project, setProject] = useState<Project>("comando-master");
  const [chatVisible, setChatVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [auditAlerts, setAuditAlerts] = useState<AuditAlert[]>([]);
  const [alertsError, setAlertsError] = useState("");
  const [alertsLoaded, setAlertsLoaded] = useState(false);

  // Interface-only state
  const [view, setView] = useState<View>("command");
  const [railExpanded, setRailExpanded] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let mounted = true;
    const loadAlerts = async () => {
      try {
        const result = await listDailyAuditAlerts();
        if (mounted) {
          setAuditAlerts(result.alerts);
          setAlertsError("");
          setAlertsLoaded(true);
        }
      } catch (error) {
        if (mounted) setAlertsError(error instanceof Error ? error.message : "Não foi possível carregar os alertas.");
      }
    };
    void loadAlerts();
    const timer = window.setInterval(() => void loadAlerts(), 60_000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", agent: "CHATGPT", text: "Command Center iniciado. Selecione um projeto e descreva o que deseja construir. Vou organizar o plano antes de qualquer alteração." },
  ]);
  const [planReady, setPlanReady] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const modeAgents = mode === "Planejar" ? [] : mode === "Conversar" ? ["GEMINI"] : mode === "Analisar" ? ["CHATGPT"] : ["GEMINI", "CHATGPT"];
  const nodesIds = ["GEMINI", "LOVABLE", "CHATGPT", "SUPABASE", "GITHUB"];
  const activeAgents = isExecuting ? nodesIds : modeAgents;
  const [approved, setApproved] = useState(false);
  const [attachments, setAttachments] = useState<string[]>([]);
  const [executionKey, setExecutionKey] = useState("");
  const [pendingRequest, setPendingRequest] = useState("");

  const send = async () => {
    // Planejar has no flow yet: the composer disables sending and nothing is dispatched.
    if (mode === "Planejar") return;
    const value = draft.trim();
    if (!value && !attachments.length) return;
    const request = value || "Anexos enviados: " + attachments.join(", ");
    setMessages((m) => [...m, { role: "user", text: request }]);
    setPendingRequest(request);
    setDraft("");
    setAttachments([]);
    setIsThinking(true);
    setPlanReady(false);
    setApproved(false);

    if (mode === "Criar" || mode === "Analisar") {
      const isAnalysisMode = mode === "Analisar";
      setMessages((m) => [...m, {
        role: "assistant",
        agent: isAnalysisMode ? "CHATGPT — LEITURA REAL DO REPOSITÓRIO" : "GEMINI + CHATGPT",
        text: isAnalysisMode
          ? "ANÁLISE INICIADA. Vou consultar o repositório no GitHub, ler os arquivos relevantes e avaliar o conteúdo antes de responder. Nenhum arquivo será alterado."
          : "IDEIA RECEBIDA. Gemini fará a primeira análise; em seguida, ChatGPT vai revisar criticamente os pontos e consolidar um único parecer. Nenhum arquivo será alterado nesta etapa."
      }]);
      try {
        const result = await analyzeProjectIdea({ data: { project, request, accessKey: executionKey } });
        setMessages((m) => [...m, {
          role: "assistant",
          agent: isAnalysisMode ? "RELATÓRIO DE ANÁLISE — ARQUIVOS LIDOS" : "PARECER CONJUNTO — GEMINI + CHATGPT",
          text: result.report
        }]);
        setPlanReady(!isAnalysisMode);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Falha inesperada na análise.";
        setMessages((m) => [...m, { role: "assistant", agent: "COMMAND CENTER", tone: "error", text: "NÃO FOI POSSÍVEL CONCLUIR A ANÁLISE. " + message + "\n\nNenhuma alteração foi feita no repositório." }]);
      } finally {
        setIsThinking(false);
      }
      return;
    }

    window.setTimeout(() => {
      setMessages((m) => [...m, {
        role: "assistant",
        agent: "GEMINI",
        text: "Entendido. Vamos explorar essa ideia sem modificar os arquivos do projeto."
      }]);
      setIsThinking(false);
    }, 650);
  };

  const approveAndExecute = async () => {
    if (!pendingRequest.trim()) return;
    setApproved(false);
    setPlanReady(false);
    setIsExecuting(true);
    setMessages((m) => [...m, { role: "assistant", agent: "COMMAND CENTER", text: "CONFIRMAÇÃO RECEBIDA. Gemini está analisando, ChatGPT está preparando as alterações e o GitHub aplicará um commit no repositório " + project + "..." }]);
    try {
      const result = await executeProjectChanges({ data: { project, request: pendingRequest, accessKey: executionKey } });
      setApproved(true);
      setMessages((m) => [...m, { role: "assistant", agent: "COMMAND CENTER", text: "EXECUÇÃO CONCLUÍDA. " + result.summary + "\n\nArquivos atualizados:\n" + result.changedFiles.map((path) => "• " + path).join("\n") + "\n\nCommit: " + result.commitSha + "\n" + result.note + "\n" + result.commitUrl }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha inesperada na execução.";
      setMessages((m) => [...m, { role: "assistant", agent: "COMMAND CENTER", tone: "error", text: "NÃO FOI POSSÍVEL APLICAR AS ALTERAÇÕES. " + message }]);
    } finally {
      setIsExecuting(false);
    }
  };

  const openAlerts = auditAlerts.filter((alert) => alert.state === "open").length;
  const status: SystemStatus = !online
    ? { tone: "error", label: "Sem rede" }
    : isExecuting
      ? { tone: "busy", label: "Executando" }
      : isThinking
        ? { tone: "busy", label: "Processando" }
        : alertsError
          ? { tone: "error", label: "Erro nos alertas" }
          : !alertsLoaded
            ? { tone: "idle", label: "Verificando" }
            : openAlerts > 0
              ? { tone: "warn", label: `${openAlerts} alerta${openAlerts > 1 ? "s" : ""}` }
              : { tone: "idle", label: "Em espera" };

  const toggleNav = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) setRailExpanded((value) => !value);
    else setDrawerOpen(true);
  };
  const navProps = {
    view,
    onSelect: setView,
    onOpenAlerts: () => setAlertsOpen(true),
    onOpenSettings: () => setSettingsOpen(true),
    openAlerts,
  };
  const activeModule = KSI_MODULES.find((module) => module.id === view);
  const tabClass = (selected: boolean) =>
    cn(
      "min-h-11 flex-1 border-b-2 px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
      selected ? "border-signal text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
    );

  return (
    <div
      ref={shellRef}
      className="fixed inset-x-0 top-[var(--ksi-top,0px)] flex h-[var(--ksi-vh,100dvh)] flex-col overflow-hidden bg-background text-foreground"
    >
      <KsiHeader
        status={status}
        openAlerts={openAlerts}
        navExpanded={railExpanded}
        onToggleNav={toggleNav}
        onOpenAlerts={() => setAlertsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      >
        <ProjectSelector projects={projects} project={project} onChange={setProject} open={projectOpen} onOpenChange={setProjectOpen} />
      </KsiHeader>

      <div className="flex min-h-0 flex-1">
        <KsiSidebar {...navProps} expanded={railExpanded} />

        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {activeModule ? (
            <ModulePanel module={activeModule} onBack={() => setView("command")} />
          ) : (
            <>
              <div role="group" aria-label="Área exibida" className="flex shrink-0 border-b border-border bg-panel lg:hidden">
                <button type="button" aria-pressed={chatVisible} onClick={() => setChatVisible(true)} className={tabClass(chatVisible)}>Chat</button>
                <button type="button" aria-pressed={!chatVisible} onClick={() => setChatVisible(false)} className={tabClass(!chatVisible)}>Rede de módulos</button>
              </div>

              <div className={cn("grid min-h-0 flex-1 grid-cols-1", chatVisible && "lg:grid-cols-[minmax(20rem,2fr)_3fr]")}>
                <section
                  aria-label="Command Center: rede de módulos"
                  className={cn("min-h-0 min-w-0 flex-col overflow-y-auto lg:border-r lg:border-border", chatVisible ? "hidden lg:flex" : "flex")}
                >
                  <div className="hidden shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2 lg:flex">
                    <h2 className="ksi-label text-muted-foreground">Command Center · rede de módulos</h2>
                    <button
                      type="button"
                      onClick={() => setChatVisible(!chatVisible)}
                      className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:border-steel hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {chatVisible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                      {chatVisible ? "Ocultar chat" : "Mostrar chat"}
                    </button>
                  </div>
                  <ModuleNetwork activeAgents={activeAgents} isExecuting={isExecuting} planReady={planReady} approved={approved} onApprove={() => void approveAndExecute()} />
                </section>

                {chatVisible && (
                  <section aria-label="Chat" className="flex min-h-0 min-w-0 flex-col">
                    <ChatHistory
                      messages={messages}
                      thinkingLabel={isThinking ? (mode === "Criar" ? "GEMINI + CHATGPT ANALISANDO..." : modeAgents.join(" + ") + " PROCESSANDO...") : null}
                      executingLabel={isExecuting ? "TODOS OS MÓDULOS EM EXECUÇÃO..." : null}
                      planReady={planReady}
                      isExecuting={isExecuting}
                      project={project}
                      onApprove={() => void approveAndExecute()}
                    />
                  </section>
                )}
              </div>
            </>
          )}

          <Composer
            mode={mode}
            onModeChange={setMode}
            draft={draft}
            onDraftChange={setDraft}
            attachments={attachments}
            onAttach={setAttachments}
            onSend={() => { setView("command"); setChatVisible(true); void send(); }}
            onMic={() => { setView("command"); setChatVisible(true); setMessages((m) => [...m, { role: "assistant", agent: "CHATGPT", text: "A entrada por voz ainda precisa de integração com o serviço de reconhecimento de fala." }]); }}
          />
        </main>
      </div>

      <KsiDrawer {...navProps} open={drawerOpen} onOpenChange={setDrawerOpen} />
      <AlertsPanel open={alertsOpen} onOpenChange={setAlertsOpen} alerts={auditAlerts} error={alertsError} />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} executionKey={executionKey} onExecutionKeyChange={setExecutionKey} />
    </div>
  );
}
