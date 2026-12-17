import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ShieldCheck, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Session } from "@supabase/supabase-js";
import ksiLogo from "../../branding/ksi-logo.png";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

const KSI_RECOVERY_REDIRECT = "com.commandcenter.mobile://auth/callback";
const fieldStyle: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: 13, borderRadius: 9, border: "1px solid #777d86", background: "#08090b", color: "#fff", fontSize: 16, touchAction: "auto", userSelect: "text", WebkitUserSelect: "text", WebkitAppearance: "none" };
const buttonStyle: React.CSSProperties = { marginTop: 14, width: "100%", padding: 13, borderRadius: 10, border: "1px solid #e0444b", background: "linear-gradient(180deg,#351014,#17080a)", color: "#f1f2f4", fontWeight: 700, letterSpacing: 1, fontSize: 13, cursor: "pointer" };

export function KsiAuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [accessCheckFailed, setAccessCheckFailed] = useState(false);
  const [nativeInputDiagnostic, setNativeInputDiagnostic] = useState("");
  const trackNativeInput = (stage: string, value?: string) => {
    if (Capacitor.isNativePlatform()) setNativeInputDiagnostic(`${stage}${typeof value === "string" ? ` · ${value.length} caracteres` : ""}`);
  };
  const accessCheckSequence = useRef(0);

  const checkAccess = async (next: Session | null) => {
    const requestId = ++accessCheckSequence.current;
    if (!next) { setSession(null); setAccessCheckFailed(false); return false; }
    const membershipDb = supabase as unknown as {
      from: (table: "ksi_members") => {
        select: (columns: "role,status") => {
          eq: (column: "user_id", value: string) => {
            maybeSingle: () => PromiseLike<{ data: { role: string; status: string } | null; error: { message: string } | null }>;
          };
        };
      };
    };
    const { data: member, error: memberError } = await membershipDb.from("ksi_members")
      .select("role,status").eq("user_id", next.user.id).maybeSingle();
    // Ignore a result from an older session check (for example, a request that
    // finishes after the user has already signed out or changed accounts).
    if (requestId !== accessCheckSequence.current) return false;
    if (memberError) {
      // A temporary network/database failure is not proof that the member is
      // pending or rejected. Fail closed, but preserve the valid auth session
      // so the user can retry instead of being forcibly signed out.
      setSession(null);
      setAccessCheckFailed(true);
      setError("Não foi possível confirmar sua autorização no momento. Verifique sua conexão e tente novamente.");
      setNotice("");
      return false;
    }
    if (member?.role !== "owner" || member?.status !== "approved") {
      setSession(null);
      setAccessCheckFailed(false);
      setNotice("Esta conta não possui a função de proprietário necessária para acessar a KSI.");
      await supabase.auth.signOut();
      return false;
    }
    setSession(next);
    setAccessCheckFailed(false);
    setError("");
    setNotice("");
    return true;
  };

  const retryAccessCheck = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!data.session) {
        setAccessCheckFailed(false);
        setError("Sua sessão expirou. Entre novamente com sua conta KSI.");
        return;
      }
      await checkAccess(data.session);
    } catch (cause) {
      setAccessCheckFailed(true);
      setError("Não foi possível verificar o acesso: " + (cause instanceof Error ? cause.message : "falha de conexão."));
    } finally { setBusy(false); }
  };

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    let appUrlListener: { remove: () => Promise<void> } | undefined;
    const processRecoveryUrl = async (rawUrl: string) => {
      try {
        const parsed = new URL(rawUrl);
        const query = parsed.searchParams;
        const hash = new URLSearchParams(parsed.hash.replace(/^#/, ""));
        const code = query.get("code");
        const tokenHash = query.get("token_hash") || hash.get("token_hash");
        const accessToken = hash.get("access_token");
        const refreshToken = hash.get("refresh_token");
        if (tokenHash) {
          const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
          if (verifyError) throw verifyError;
        } else if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
        } else if (accessToken && refreshToken) {
          const { error: sessionError } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          if (sessionError) throw sessionError;
        } else return;
        if (!active) return;
        setRecoveryMode(true); setForgotMode(false); setError("");
        setNotice("Link confirmado. Escolha uma nova senha para sua conta KSI.");
      } catch (cause) {
        if (active) setError("Não foi possível validar o link de recuperação: " + (cause instanceof Error ? cause.message : "Link inválido ou expirado."));
      }
    };
    if (Capacitor.isNativePlatform()) {
      void App.addListener("appUrlOpen", ({ url }) => { void processRecoveryUrl(url); })
        .then(listener => { appUrlListener = listener; })
        .catch(cause => console.error("[KSI auth] Falha ao registrar link profundo.", cause));
      void App.getLaunchUrl().then(launch => { if (launch?.url) void processRecoveryUrl(launch.url); })
        .catch(cause => console.error("[KSI auth] Falha ao ler link de inicialização.", cause));
    }
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      if (active) {
        void Promise.resolve().then(() => checkAccess(next)).catch(cause => {
          if (!active) return;
          setSession(null);
          setAccessCheckFailed(true);
          setError("Não foi possível confirmar a autorização da sessão: " + (cause instanceof Error ? cause.message : String(cause)));
        });
      }
      setReady(true);
    });
    unsubscribe = () => listener.subscription.unsubscribe();
    const authInitializationTimer = window.setTimeout(() => {
      if (active) { setError("A verificação inicial demorou mais que o esperado. Tente novamente."); setReady(true); }
    }, 10000);
    void supabase.auth.getSession().then(async ({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) throw sessionError;
      await checkAccess(data.session);
    }).catch(cause => {
      if (!active) return;
      setSession(null);
      setAccessCheckFailed(true);
      setError("Não foi possível verificar a sessão no Supabase: " + (cause instanceof Error ? cause.message : String(cause)));
    }).finally(() => {
      if (authInitializationTimer !== undefined) window.clearTimeout(authInitializationTimer);
      if (active) setReady(true);
    });
    return () => {
      active = false;
      if (authInitializationTimer !== undefined) window.clearTimeout(authInitializationTimer);
      unsubscribe();
      void appUrlListener?.remove();
    };
  }, []);

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) throw signInError;
      await checkAccess(data.session);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível entrar.");
    } finally { setBusy(false); }
  };

  const requestPasswordReset = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const targetEmail = email.trim();
      if (!targetEmail) throw new Error("Informe o e-mail da conta KSI.");
      const redirectTo = Capacitor.isNativePlatform() ? KSI_RECOVERY_REDIRECT : `${window.location.origin}/`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(targetEmail, { redirectTo });
      if (resetError) throw resetError;
      setNotice("Enviamos um link de recuperação para " + targetEmail + ". Confira também o spam.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível enviar o e-mail."); }
    finally { setBusy(false); }
  };

  const saveNewPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      setPassword(""); setNewPassword(""); setRecoveryMode(false);
      setNotice("Senha atualizada. Sua conta KSI já está pronta.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a senha."); }
    finally { setBusy(false); }
  };

  const gateStyle: React.CSSProperties = { minHeight: "100vh", width: "100%", boxSizing: "border-box", display: "grid", placeItems: "center", padding: 24, background: "radial-gradient(ellipse at 50% 42%,#17191d 0%,#08090b 55%,#030405 100%)", color: "#e8e9ec", fontFamily: "system-ui, sans-serif" };
  const cardStyle: React.CSSProperties = { width: "100%", maxWidth: 440, margin: "auto", padding: 24, border: "1px solid #9da2aa88", borderRadius: 20, background: "linear-gradient(160deg,#17181b,#090a0c)", color: "#e8e9ec", boxShadow: "0 12px 42px #000b,0 0 24px #e0444b18", boxSizing: "border-box" };
  const labelStyle: React.CSSProperties = { display: "grid", gap: 8, margin: "18px 0", color: "#d2d4d9", fontSize: 13, fontWeight: 700 };
  if (!ready) return <main style={gateStyle}><p style={{ color: "#e0444b", fontSize: 16 }}>KSI — Verificando acesso seguro...</p></main>;
  if (recoveryMode) return <main style={gateStyle}><form onSubmit={saveNewPassword} style={cardStyle}>
    <div style={{ display: "flex", justifyContent: "center" }}><img src={ksiLogo} alt="Logo KSI" style={{ width: 112, height: 112, objectFit: "contain", background: "transparent", display: "block" }}/></div>
    <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#e5e7eb", fontWeight: 700 }}><ShieldCheck size={20}/> NOVA SENHA KSI</div>
    <label style={labelStyle}>NOVA SENHA<input style={fieldStyle} type="password" autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={newPassword} onFocus={() => trackNativeInput("foco: nova senha")} onBeforeInput={() => trackNativeInput("beforeinput: nova senha")} onInput={event => { setNewPassword(event.currentTarget.value); trackNativeInput("input: nova senha", event.currentTarget.value); }} onChange={event => { setNewPassword(event.target.value); trackNativeInput("change: nova senha", event.target.value); }} required minLength={8}/></label>
    {error && <p role="alert" style={{ color: "#ffb4b4", fontSize: 12 }}>{error}</p>}
    {notice && <p role="status" style={{ color: "#e5e7eb", fontSize: 12 }}>{notice}</p>}
    <button style={buttonStyle} type="submit" disabled={busy}>{busy ? "SALVANDO..." : "SALVAR NOVA SENHA"}</button>
  </form></main>;
  if (!session) return <main style={gateStyle}><form onSubmit={forgotMode ? event => { event.preventDefault(); void requestPasswordReset(); } : signIn} style={cardStyle}>
    <div style={{ display: "flex", justifyContent: "center" }}><img src={ksiLogo} alt="Logo KSI" style={{ width: 120, height: 120, objectFit: "contain", background: "transparent", display: "block" }}/></div>
    <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#e5e7eb", fontWeight: 700, letterSpacing: 1.4 }}><ShieldCheck size={20}/> ACESSO AO KSI</div>
    <p style={{ color: "#aeb2b9", fontSize: 13, lineHeight: 1.6 }}>Entre com a conta de proprietário cadastrada na KSI.</p>
    <label style={labelStyle}>E-MAIL<input style={fieldStyle} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={email} onFocus={() => trackNativeInput("foco: e-mail")} onBeforeInput={() => trackNativeInput("beforeinput: e-mail")} onInput={event => { setEmail(event.currentTarget.value); trackNativeInput("input: e-mail", event.currentTarget.value); }} onChange={event => { setEmail(event.target.value); trackNativeInput("change: e-mail", event.target.value); }} required/></label>
    {!forgotMode && <label style={labelStyle}>SENHA<input style={fieldStyle} type="password" autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={password} onFocus={() => trackNativeInput("foco: senha")} onBeforeInput={() => trackNativeInput("beforeinput: senha")} onInput={event => { setPassword(event.currentTarget.value); trackNativeInput("input: senha", event.currentTarget.value); }} onChange={event => { setPassword(event.target.value); trackNativeInput("change: senha", event.target.value); }} required/></label>}
    {Capacitor.isNativePlatform() && <p role="status" aria-live="polite" style={{ color: "#8f98a3", fontSize: 10, margin: "4px 0", minHeight: 14 }}>Diagnóstico de teclado: {nativeInputDiagnostic || "aguardando foco"}</p>}
    {error && <p role="alert" style={{ color: "#ffb4b4", fontSize: 12, lineHeight: 1.6 }}>{error}</p>}
    {accessCheckFailed && <button style={{ ...buttonStyle, background: "transparent", borderColor: "#777d86" }} type="button" disabled={busy} onClick={() => void retryAccessCheck()}>{busy ? "VERIFICANDO..." : "TENTAR NOVAMENTE"}</button>}
    {notice && <p role="status" style={{ color: "#e5e7eb", fontSize: 12, lineHeight: 1.6 }}>{notice}</p>}
    {forgotMode ? <>
      <button style={buttonStyle} type="button" disabled={busy} onClick={() => void requestPasswordReset()}>{busy ? "ENVIANDO..." : "ENVIAR LINK DE RECUPERAÇÃO"}</button>
      <button style={{ ...buttonStyle, background: "transparent", borderColor: "#777d86" }} type="button" onClick={() => { setForgotMode(false); setError(""); setNotice(""); }}><ArrowLeft size={14}/> VOLTAR AO LOGIN</button>
    </> : <>
      <button style={buttonStyle} type="submit" disabled={busy}>{busy ? "AGUARDE..." : "ENTRAR"}</button>
      <button style={{ ...buttonStyle, background: "transparent", borderColor: "#777d86" }} type="button" onClick={() => { setForgotMode(true); setError(""); setNotice(""); }}>ESQUECI MINHA SENHA</button>
    </>}
  </form></main>;
  return <>{children}</>;
}
