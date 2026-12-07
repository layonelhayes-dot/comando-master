import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Hammer, Loader2, Smartphone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { validateKsiProjectBuildRequest } from "@/lib/ks-c/builds";

export const Route = createFileRoute("/ks-c-builder")({ component: KsicBuilderPage });

const REPOSITORY = "comando-master";
const WORKFLOW_PATH = ".github/workflows/ks-c-native-android.yml";

type BuildRun = {
  id: number;
  name: string;
  display_title: string;
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
  head_branch: string;
};

function KsicBuilderPage() {
  const [appName, setAppName] = useState("Meu Aplicativo");
  const [applicationId, setApplicationId] = useState("com.ksi.meuapp");
  const [screenTitle, setScreenTitle] = useState("Bem-vindo");
  const [welcomeMessage, setWelcomeMessage] = useState("Seu aplicativo foi criado com o KS-C.");
  const [secondScreenTitle, setSecondScreenTitle] = useState("Mais recursos");
  const [secondScreenMessage, setSecondScreenMessage] = useState("Esta é a segunda tela nativa do seu aplicativo.");
  const [actionButtonLabel, setActionButtonLabel] = useState("TESTAR AÇÃO NATIVA");
  const [accentColor, setAccentColor] = useState("#00FF66");
  const [appSpec, setAppSpec] = useState(JSON.stringify({ start: "cadastro", screens: [{ id: "cadastro", title: "Cadastro", message: "Crie, consulte, edite e exclua registros armazenados no dispositivo.", showRecords: true, fields: [{ id: "name", label: "Nome", placeholder: "Digite o nome", required: true, maxLength: 80 }, { id: "email", label: "E-mail", placeholder: "voce@exemplo.com", required: false, maxLength: 120 }], actions: [{ label: "SALVAR REGISTRO", type: "save_record" }, { label: "LIMPAR REGISTROS", type: "reset_records" }, { label: "INÍCIO", type: "navigate", target: "home" }] }, { id: "home", title: "Início", message: "Aplicativo nativo criado com KS-C.", showCounter: true, actions: [{ label: "CONTAR AÇÃO", type: "increment_counter" }, { label: "ABRIR CADASTRO", type: "navigate", target: "cadastro" }] }] }, null, 2));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [workflowUrl] = useState("https://github.com/layonelhayes-dot/comando-master/actions/workflows/ks-c-project-build.yml");
  const [runs, setRuns] = useState<BuildRun[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [sourceRepository, setSourceRepository] = useState("layonelhayes-dot/comando-master");
  const [sourceCommitSha, setSourceCommitSha] = useState("");
  const [sourcePath, setSourcePath] = useState(".");
  const [projectBuildBusy, setProjectBuildBusy] = useState(false);
  const [criticalBuildMode, setCriticalBuildMode] = useState<"capacitor" | "native" | null>(null);
  const [reauthPassword, setReauthPassword] = useState("");
  const [criticalConfirmBusy, setCriticalConfirmBusy] = useState(false);
  const [criticalConfirmError, setCriticalConfirmError] = useState("");
  let previewScreens: Array<{ id: string; title: string; message?: string; actions?: Array<{ label: string; type: string }> }> = [];
  try {
    const preview = JSON.parse(appSpec);
    if (Array.isArray(preview.screens)) previewScreens = preview.screens.slice(0, 4);
  } catch {
    previewScreens = [];
  }

  const refreshRuns = async () => {
    setLoadingRuns(true);
    try {
      const { data, error } = await supabase.functions.invoke("command-center", {
        body: { action: "github-runs", project: REPOSITORY },
      });
      if (error) throw error;
      setRuns((data?.runs ?? []).filter((run: BuildRun) => /KS-C (GitHub Project|Native) Android Builder/i.test(run.name)).slice(0, 8));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar o histórico de builds.");
    } finally {
      setLoadingRuns(false);
    }
  };

  const buildCapacitorProject = async () => {
    setError("");
    setStatus("");
    const validation = validateKsiProjectBuildRequest({
      sourceRepository,
      sourceCommitSha,
      sourcePath,
      platform: "android",
      variant: "debug",
      appName,
      applicationId,
    });
    if (!validation.valid || !validation.normalized) {
      setError(validation.errors.join(" "));
      return;
    }
    setCriticalBuildMode("capacitor");
    setReauthPassword("");
    setCriticalConfirmError("");
  };

  const executeCapacitorProject = async () => {
    const validation = validateKsiProjectBuildRequest({
      sourceRepository,
      sourceCommitSha,
      sourcePath,
      platform: "android",
      variant: "debug",
      appName,
      applicationId,
    });
    if (!validation.valid || !validation.normalized) {
      setError(validation.errors.join(" "));
      return;
    }
    setProjectBuildBusy(true);
    try {
      const { data: workflowData, error: workflowError } = await supabase.functions.invoke("command-center", {
        body: { action: "github-workflows", project: REPOSITORY },
      });
      if (workflowError) throw workflowError;
      const workflow = (workflowData?.workflows ?? []).find((item: { id: number; path: string; state: string }) =>
        item.path === ".github/workflows/ks-c-project-build.yml" && item.state === "active"
      );
      if (!workflow?.id) throw new Error("O workflow genérico Capacitor do KS-C não está ativo no GitHub.");
      const { data, error: dispatchError } = await supabase.functions.invoke("command-center", {
        body: {
          action: "github-dispatch",
          project: REPOSITORY,
          confirmedCritical: true,
          workflowId: workflow.id,
          inputs: {
            source_repository: validation.normalized.sourceRepository,
            source_commit_sha: validation.normalized.sourceCommitSha,
            source_path: validation.normalized.sourcePath ?? ".",
            app_name: validation.normalized.appName,
            application_id: validation.normalized.applicationId,
          },
        },
      });
      if (dispatchError) throw dispatchError;
      if (!data?.success) throw new Error(data?.error || "O GitHub não confirmou o início do empacotamento.");
      setStatus("Build Capacitor enviado ao GitHub Actions para o commit " + validation.normalized.sourceCommitSha.slice(0, 12) + ". O artefato e a proveniência serão anexados à execução.");
      void refreshRuns();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível iniciar o build genérico do KS-C.");
    } finally {
      setProjectBuildBusy(false);
    }
  };

  const build = async () => {
    setError("");
    setStatus("");
    if (!appName.trim() || appName.length > 50) {
      setError("O nome do aplicativo deve ter entre 1 e 50 caracteres.");
      return;
    }
    if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(applicationId)) {
      setError("Use um identificador Android como com.empresa.aplicativo.");
      return;
    }
    if (!screenTitle.trim() || screenTitle.length > 60 || !welcomeMessage.trim() || welcomeMessage.length > 240 ||
        !secondScreenTitle.trim() || secondScreenTitle.length > 60 || !secondScreenMessage.trim() || secondScreenMessage.length > 240 ||
        !actionButtonLabel.trim() || actionButtonLabel.length > 32) {
      setError("Confira os textos das duas telas e do botão (limites de 32 a 240 caracteres).");
      return;
    }
    let parsedSpec: { start?: string; screens?: Array<{ id?: string; title?: string; message?: string; showRecords?: boolean; fields?: Array<{ id?: string; label?: string; placeholder?: string; required?: boolean; maxLength?: number }>; actions?: Array<{ label?: string; type?: string; target?: string }> }> };
    try {
      parsedSpec = JSON.parse(appSpec);
      if (!Array.isArray(parsedSpec.screens) || parsedSpec.screens.length < 1 || parsedSpec.screens.length > 12) {
        throw new Error("A especificação precisa ter de 1 a 12 telas.");
      }
      const ids = parsedSpec.screens.map(screen => screen.id);
      if (ids.some(id => !id || !/^[a-z][a-z0-9_-]{0,31}$/.test(id)) || new Set(ids).size !== ids.length || !ids.includes(parsedSpec.start)) {
        throw new Error("Confira os IDs únicos das telas e a tela inicial.");
      }
      for (const screen of parsedSpec.screens) {
        if (!screen.title || screen.title.length > 60 || (screen.message?.length ?? 0) > 240 || (screen.actions?.length ?? 0) > 8 || (screen.fields?.length ?? 0) > 12) {
          throw new Error("Cada tela aceita título até 60, mensagem até 240, 12 campos e 8 ações.");
        }
        const fieldIds = (screen.fields ?? []).map(field => field.id);
        if (fieldIds.some(id => !id || !/^[a-z][a-z0-9_-]{0,31}$/.test(id)) || new Set(fieldIds).size !== fieldIds.length) {
          throw new Error("IDs dos campos devem ser únicos e usar letras minúsculas, números, hífen ou sublinhado.");
        }
        for (const field of screen.fields ?? []) {
          if (!field.label || field.label.length > 40 || (field.placeholder?.length ?? 0) > 60 ||
              (field.required != null && typeof field.required !== "boolean") ||
              (field.maxLength != null && (!Number.isInteger(field.maxLength) || field.maxLength < 1 || field.maxLength > 200))) {
            throw new Error("Confira rótulo, placeholder, required e maxLength dos campos.");
          }
        }
        for (const action of screen.actions ?? []) {
          if (!action.label || action.label.length > 32 ||
              (action.type === "navigate" && !ids.includes(action.target)) ||
              !["navigate", "increment_counter", "reset_counter", "save_form", "reset_form", "save_record", "reset_records"].includes(action.type ?? "") ||
              (["save_form", "reset_form", "save_record"].includes(action.type ?? "") && !(screen.fields?.length)) ||
              (["save_record", "reset_records"].includes(action.type ?? "") && screen.showRecords !== true)) {
            throw new Error("Ação inválida: save_form/reset_form exigem campos; save_record/reset_records exigem campos e showRecords=true.");
          }
        }
      }
      if (new TextEncoder().encode(appSpec).length > 12000) throw new Error("A especificação ultrapassa 12 KB.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Especificação JSON inválida.");
      return;
    }
    setCriticalBuildMode("native");
    setReauthPassword("");
    setCriticalConfirmError("");
    return;
  };

  const executeNativeBuild = async () => {
    setBusy(true);
    try {
      const { data: workflowData, error: workflowError } = await supabase.functions.invoke("command-center", {
        body: { action: "github-workflows", project: REPOSITORY },
      });
      if (workflowError) throw workflowError;
      const workflow = (workflowData?.workflows ?? []).find((item: { path: string; state: string }) =>
        item.path === WORKFLOW_PATH && item.state === "active"
      );
      if (!workflow?.id) throw new Error("O workflow do KS-C não está ativo no GitHub.");
      const { data, error: dispatchError } = await supabase.functions.invoke("command-center", {
        body: {
          action: "github-dispatch",
          project: REPOSITORY,
          confirmedCritical: true,
          workflowId: workflow.id,
          
          inputs: {
            app_name: appName.trim(),
            application_id: applicationId.trim(),
            screen_title: screenTitle.trim(),
            welcome_message: welcomeMessage.trim(),
            second_screen_title: secondScreenTitle.trim(),
            second_screen_message: secondScreenMessage.trim(),
            action_button_label: actionButtonLabel.trim(),
            accent_color: accentColor,
            app_spec: appSpec,
          },
        },
      });
      if (dispatchError) throw dispatchError;
      if (!data?.success) throw new Error(data?.error || "O GitHub não confirmou o início do build.");
      setStatus("Build enviado ao GitHub Actions. O APK será anexado à execução quando a compilação terminar.");
      void refreshRuns();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível iniciar o build. Confira a conexão GitHub do KSI.");
    } finally {
      setBusy(false);
    }
  };

  const confirmCriticalBuild = async () => {
    if (!criticalBuildMode) return;
    setCriticalConfirmBusy(true);
    setCriticalConfirmError("");
    try {
      const { data: current, error: currentError } = await supabase.auth.getUser();
      if (currentError) throw currentError;
      if (!current.user?.email) throw new Error("Não foi possível identificar a conta KSI autenticada.");

      // Signing in again refreshes auth_time. The backend independently checks
      // the JWT age and the explicit confirmedCritical flag before dispatch.
      const { data: reauthenticated, error: reauthError } = await supabase.auth.signInWithPassword({
        email: current.user.email,
        password: reauthPassword,
      });
      if (reauthError) throw new Error("Reautenticação não concluída. Confira sua senha e tente novamente.");
      if (!reauthenticated.session || reauthenticated.user?.id !== current.user.id) {
        throw new Error("A reautenticação não corresponde à conta KSI atual.");
      }

      const selectedBuild = criticalBuildMode;
      setCriticalBuildMode(null);
      setReauthPassword("");
      if (selectedBuild === "capacitor") await executeCapacitorProject();
      else await executeNativeBuild();
    } catch (cause) {
      setCriticalConfirmError(cause instanceof Error ? cause.message : "Não foi possível confirmar a operação crítica.");
    } finally {
      setCriticalConfirmBusy(false);
    }
  };

  const fieldClass = "w-full rounded-lg border border-emerald-900 bg-black/40 px-3 py-3 text-white outline-none focus:border-emerald-400";

  return (
    <main className="min-h-screen bg-[#050a07] px-4 py-8 text-white">
      <div className="mx-auto max-w-2xl space-y-6">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-emerald-300 hover:text-emerald-200">
          <ArrowLeft size={16} /> Voltar ao KSI
        </Link>
        <header className="space-y-2">
          <p className="text-xs font-semibold tracking-[0.28em] text-emerald-400">KSI · FERRAMENTA INTERNA</p>
          <h1 className="text-3xl font-bold tracking-wide">KS-C App Builder</h1>
          <p className="text-sm text-emerald-100/65">Empacote projetos reais do GitHub com Capacitor usando repositório e SHA imutáveis. O construtor JSON abaixo é um protótipo nativo legado, separado do pipeline genérico.</p>
        </header>

        <section className="space-y-5 rounded-2xl border border-emerald-500/25 bg-emerald-950/20 p-5">
          <div className="flex items-center gap-3">
            <Smartphone className="text-emerald-300" />
            <div>
              <h2 className="font-semibold">Identidade do aplicativo</h2>
              <p className="text-xs text-emerald-100/55">Nome e identificador usados na compilação do APK.</p>
            </div>
          </div>

          <label className="block space-y-2 text-sm">
            <span className="text-emerald-100/80">Nome do aplicativo</span>
            <input value={appName} onChange={event => setAppName(event.target.value)} maxLength={50} className={fieldClass} />
          </label>

          <label className="block space-y-2 text-sm">
            <span className="text-emerald-100/80">Identificador Android</span>
            <input value={applicationId} onChange={event => setApplicationId(event.target.value)} maxLength={150} autoCapitalize="none" className={`${fieldClass} font-mono`} />
          </label>

          <div className="space-y-4 rounded-xl border border-emerald-400/30 bg-black/30 p-4">
            <div>
              <h3 className="text-sm font-semibold text-emerald-300">Empacotar projeto existente · Capacitor</h3>
              <p className="mt-1 text-xs text-emerald-100/55">O KS-C baixa um commit imutável do GitHub, valida o projeto Capacitor e gera o APK Android com proveniência. Não usa a especificação JSON legada.</p>
            </div>
            <label className="block space-y-2 text-sm">
              <span className="text-emerald-100/80">Repositório de origem</span>
              <input value={sourceRepository} onChange={event => setSourceRepository(event.target.value)} maxLength={205} placeholder="proprietario/repositorio" className={`${fieldClass} font-mono`} />
            </label>
            <label className="block space-y-2 text-sm">
              <span className="text-emerald-100/80">Commit SHA completo (40 caracteres)</span>
              <input value={sourceCommitSha} onChange={event => setSourceCommitSha(event.target.value.trim())} maxLength={40} placeholder="40 caracteres hexadecimais" spellCheck={false} className={`${fieldClass} font-mono text-xs`} />
            </label>
            <label className="block space-y-2 text-sm">
              <span className="text-emerald-100/80">Diretório do projeto dentro do repositório</span>
              <input value={sourcePath} onChange={event => setSourcePath(event.target.value)} maxLength={200} placeholder="." className={`${fieldClass} font-mono`} />
            </label>
            <p className="text-[11px] text-white/45">Plataforma disponível neste workflow: Android debug. iOS, Windows, AAB e assinatura release ainda não estão habilitados neste pipeline.</p>
            <button type="button" onClick={() => void buildCapacitorProject()} disabled={projectBuildBusy} className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/40 px-4 py-3 text-sm font-bold text-emerald-100 disabled:opacity-50">
              {projectBuildBusy ? <Loader2 size={16} className="animate-spin" /> : <Hammer size={16} />}
              {projectBuildBusy ? "VALIDANDO E ENVIANDO..." : "EMPACOTAR PROJETO CAPACITOR"}
            </button>
          </div>

          <div className="space-y-3 rounded-xl border border-white/10 p-4">
            <h3 className="text-sm font-semibold text-emerald-300">Tela 1 · Início</h3>
            <label className="block space-y-2 text-sm">
              <span className="text-emerald-100/80">Título</span>
              <input value={screenTitle} onChange={event => setScreenTitle(event.target.value)} maxLength={60} className={fieldClass} />
            </label>
            <label className="block space-y-2 text-sm">
              <span className="text-emerald-100/80">Mensagem</span>
              <textarea value={welcomeMessage} onChange={event => setWelcomeMessage(event.target.value)} maxLength={240} rows={3} className={fieldClass} />
            </label>
            <label className="block space-y-2 text-sm">
              <span className="text-emerald-100/80">Texto do botão de ação</span>
              <input value={actionButtonLabel} onChange={event => setActionButtonLabel(event.target.value)} maxLength={32} className={fieldClass} />
            </label>
          </div>

          <div className="space-y-3 rounded-xl border border-white/10 p-4">
            <h3 className="text-sm font-semibold text-emerald-300">Tela 2 · Conteúdo</h3>
            <label className="block space-y-2 text-sm">
              <span className="text-emerald-100/80">Título</span>
              <input value={secondScreenTitle} onChange={event => setSecondScreenTitle(event.target.value)} maxLength={60} className={fieldClass} />
            </label>
            <label className="block space-y-2 text-sm">
              <span className="text-emerald-100/80">Mensagem</span>
              <textarea value={secondScreenMessage} onChange={event => setSecondScreenMessage(event.target.value)} maxLength={240} rows={3} className={fieldClass} />
            </label>
          </div>

          <div className="space-y-3 rounded-xl border border-emerald-400/20 p-4">
            <div>
              <h3 className="text-sm font-semibold text-emerald-300">Protótipo nativo legado · JSON</h3>
              <p className="mt-1 text-xs text-emerald-100/55">Defina de 1 a 12 telas e ações em JSON. O KS-C valida IDs, destinos e tipos de ação antes de compilar o APK.</p>
            </div>
            <textarea
              value={appSpec}
              onChange={event => setAppSpec(event.target.value)}
              rows={16}
              spellCheck={false}
              aria-label="Especificação JSON das telas do aplicativo"
              className={`${fieldClass} font-mono text-xs leading-relaxed`}
            />
            <p className="text-[11px] text-white/45">Ações: navigate, increment_counter, reset_counter, save_form, reset_form, save_record e reset_records. Registros podem ser criados, listados, editados e excluídos no armazenamento local do Android. Tamanho máximo: 12 KB.</p>
          </div>

          <label className="flex items-center justify-between gap-4 text-sm">
            <span className="text-emerald-100/80">Cor principal</span>
            <span className="flex items-center gap-3">
              <span className="font-mono text-xs text-emerald-100/60">{accentColor}</span>
              <input type="color" value={accentColor} onChange={event => setAccentColor(event.target.value.toUpperCase())} className="h-10 w-14 cursor-pointer rounded border-0 bg-transparent" />
            </span>
          </label>

          <div className="rounded-xl border border-white/10 bg-black/30 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold tracking-[0.2em] text-emerald-400">PRÉVIA · ESPECIFICAÇÃO</p>
              <span className="text-[10px] text-white/45">{previewScreens.length} tela(s) detectada(s)</span>
            </div>
            <div className="space-y-3 rounded-lg p-4" style={{ backgroundColor: "#070e0a" }}>
              <p className="text-center text-xs font-bold tracking-widest" style={{ color: accentColor }}>{appName.toUpperCase()}</p>
              {previewScreens.length === 0 ? (
                <p className="py-4 text-center text-xs text-amber-300">JSON ainda não válido para pré-visualização.</p>
              ) : previewScreens.map((screen, index) => (
                <div key={screen.id || index} className="rounded-lg border border-white/10 p-3">
                  <p className="text-[10px] text-emerald-300">TELA {index + 1} · {screen.id}</p>
                  <p className="mt-1 text-lg font-semibold">{screen.title || "Sem título"}</p>
                  <p className="mt-1 text-xs text-white/60">{screen.message || "Sem mensagem"}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(screen.actions ?? []).map((action, actionIndex) => (
                      <span key={actionIndex} className="rounded px-2 py-1 text-[10px] font-semibold text-black" style={{ backgroundColor: accentColor }}>{action.label || action.type}</span>
                    ))}
                  </div>
                </div>
              ))}
              {previewScreens.length > 4 && <p className="text-center text-[10px] text-white/45">+ {previewScreens.length - 4} tela(s) adicionais na especificação</p>}
            </div>
          </div>

          {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
          {criticalBuildMode && (
            <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" role="presentation">
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="ksc-critical-confirm-title"
                className="w-full max-w-md space-y-4 rounded-2xl border border-amber-400/40 bg-[#07100a] p-5 shadow-2xl"
              >
                <div className="space-y-2">
                  <p className="text-xs font-bold tracking-[0.2em] text-amber-300">AUTORIZAÇÃO CRÍTICA</p>
                  <h2 id="ksc-critical-confirm-title" className="text-lg font-bold text-white">Confirmar disparo do GitHub Actions</h2>
                  <p className="text-sm leading-relaxed text-white/70">
                    Você está autorizando o KS-C a iniciar {criticalBuildMode === "capacitor" ? "um build Android Capacitor do repositório e commit informados" : "um build do protótipo Android nativo com a especificação JSON atual"}.
                    Isso criará uma execução e artefatos no GitHub Actions. Nenhuma branch será mesclada.
                  </p>
                </div>
                <label className="block space-y-2 text-sm">
                  <span className="text-emerald-100/80">Confirme sua senha atual da conta KSI para reautenticar</span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={reauthPassword}
                    onChange={event => setReauthPassword(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === "Enter" && reauthPassword && !criticalConfirmBusy) void confirmCriticalBuild();
                    }}
                    className={fieldClass}
                    autoFocus
                  />
                </label>
                {criticalConfirmError && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-200">{criticalConfirmError}</p>}
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => { setCriticalBuildMode(null); setReauthPassword(""); setCriticalConfirmError(""); }}
                    disabled={criticalConfirmBusy}
                    className="flex-1 rounded-lg border border-white/15 px-3 py-3 text-sm text-white/70 disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void confirmCriticalBuild()}
                    disabled={!reauthPassword || criticalConfirmBusy}
                    className="flex-1 rounded-lg bg-amber-300 px-3 py-3 text-sm font-bold text-black disabled:opacity-50"
                  >
                    {criticalConfirmBusy ? "REAUTENTICANDO..." : "CONFIRMAR E INICIAR"}
                  </button>
                </div>
              </section>
            </div>
          )}

          {status && <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-950/40 p-3 text-sm text-emerald-100">{status}</p>}

          <button onClick={() => void build()} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-4 font-bold text-black disabled:opacity-50" style={{ backgroundColor: accentColor }}>
            {busy ? <Loader2 size={18} className="animate-spin" /> : <Hammer size={18} />}
            {busy ? "ENVIANDO PARA COMPILAÇÃO..." : "GERAR APK ANDROID NATIVO"}
          </button>
          <a href={workflowUrl} target="_blank" rel="noreferrer" className="block text-center text-xs text-emerald-300 underline underline-offset-4">Abrir página de builds no GitHub</a>
          <div className="space-y-3 border-t border-emerald-500/20 pt-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">Histórico de compilações</h3>
              <button type="button" onClick={() => void refreshRuns()} disabled={loadingRuns} className="text-xs text-emerald-300 underline disabled:opacity-50">
                {loadingRuns ? "Atualizando..." : "Atualizar"}
              </button>
            </div>
            {runs.length === 0 ? (
              <p className="text-xs text-white/45">Nenhuma execução carregada. Atualize depois de iniciar uma compilação.</p>
            ) : runs.map(run => (
              <a key={run.id} href={run.html_url} target="_blank" rel="noreferrer" className="block rounded-lg border border-white/10 bg-black/20 p-3 hover:border-emerald-500/40">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">{run.display_title || run.name}</span>
                  <span className={run.conclusion === "success" ? "text-[10px] text-emerald-300" : run.conclusion === "failure" ? "text-[10px] text-red-300" : "text-[10px] text-amber-300"}>
                    {run.conclusion || run.status}
                  </span>
                </div>
                <p className="mt-1 text-[10px] text-white/45">{new Date(run.created_at).toLocaleString("pt-BR")} · {run.head_branch}</p>
                <p className="mt-1 text-[10px] text-emerald-300">Abrir execução e artefatos do APK ↗</p>
              </a>
            ))}
          </div>
        </section>

        <p className="text-xs leading-relaxed text-white/40">O gerador aceita até 12 telas declarativas, navegação validada, formulários e CRUD local persistido (criar, listar, editar e excluir registros). Ainda faltam fluxos arbitrários, integração Supabase por app, assinatura release e validação em aparelhos físicos.</p>
      </div>
    </main>
  );
}
