import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ShieldCheck, Mail, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Session } from "@supabase/supabase-js";
import ksiLogo from "../../branding/ksi-logo.svg";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

const KSI_RECOVERY_REDIRECT = "com.commandcenter.mobile://auth/callback";

const ADMIN_EMAIL = "Layo.hayes@gmail.com";
const fieldStyle: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: 13, borderRadius: 9, border: "1px solid #00ff6655", background: "#020704", color: "#fff", fontSize: 16 };
const buttonStyle: React.CSSProperties = { marginTop: 18, width: "100%", padding: 13, borderRadius: 10, border: "1px solid #00ff66", background: "#063817", color: "#caffd7", fontWeight: 700, letterSpacing: 1, fontSize: 13, cursor: "pointer" };

export function KsiAuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState(ADMIN_EMAIL);
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [signupMode, setSignupMode] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);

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
        } else {
          return;
        }

        if (!active) return;
        setRecoveryMode(true);
        setForgotMode(false);
        setError("");
        setNotice("Link confirmado. Escolha uma nova senha para sua conta KSI.");
      } catch (cause) {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Link inválido ou expirado.";
        setError("Não foi possível validar o link de recuperação: " + message);
      }
    };

    if (Capacitor.isNativePlatform()) {
      void App.addListener("appUrlOpen", ({ url }) => { void processRecoveryUrl(url); })
        .then(listener => { appUrlListener = listener; })
        .catch(cause => console.error("[KSI auth] Não foi possível registrar o link profundo.", cause));
      void App.getLaunchUrl().then(launch => {
        if (launch?.url) void processRecoveryUrl(launch.url);
      }).catch(cause => console.error("[KSI auth] Não foi possível ler o link de inicialização.", cause));
    }

    try {
      const { data: listener } = supabase.auth.onAuthStateChange((event, next) => {
        if (event === "PASSWORD_RECOVERY") {
          setRecoveryMode(true);
          setForgotMode(false);
          setNotice("Link confirmado. Escolha uma nova senha para sua conta KSI.");
        }
        if (next?.user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
          setSession(next);
          setError("");
        } else {
          setSession(null);
          if (next) void supabase.auth.signOut();
        }
        setReady(true);
      });
      unsubscribe = () => listener.subscription.unsubscribe();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      console.error("[KSI auth] Não foi possível iniciar o listener de autenticação.", cause);
      setError("Falha ao iniciar a autenticação: " + message);
      setReady(true);
    }

    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) throw sessionError;
      const current = data.session;
      if (current && current.user.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
        void supabase.auth.signOut();
        setSession(null);
      } else setSession(current);
    }).catch((cause: unknown) => {
      if (!active) return;
      const message = cause instanceof Error ? cause.message : String(cause);
      console.error("[KSI auth] Falha ao recuperar a sessão.", cause);
      setSession(null);
      setError("Não foi possível verificar a sessão no Supabase: " + message);
    }).finally(() => {
      if (active) setReady(true);
    });

    return () => {
      active = false;
      unsubscribe();
      void appUrlListener?.remove();
    };
  }, []);

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) throw signInError;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível entrar.");
    } finally {
      setBusy(false);
    }
  };

  const signUp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const targetEmail = email.trim().toLowerCase();
      if (targetEmail !== ADMIN_EMAIL.toLowerCase()) {
        throw new Error("O cadastro está restrito ao e-mail administrador autorizado do KSI.");
      }
      if (password.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
      const emailRedirectTo = Capacitor.isNativePlatform()
        ? KSI_RECOVERY_REDIRECT
        : `${window.location.origin}/`;
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: targetEmail,
        password,
        options: { emailRedirectTo, data: { full_name: "Administrador KSI" } },
      });
      if (signUpError) throw signUpError;
      if (data.session) {
        setNotice("Conta criada e sessão iniciada. O KSI está pronto.");
      } else {
        setNotice("Cadastro enviado! Confirme o endereço pelo link enviado por e-mail. Depois volte ao KSI e faça login.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível criar a conta.");
    } finally {
      setBusy(false);
    }
  };

  const requestPasswordReset = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const targetEmail = email.trim();
      if (!targetEmail) throw new Error("Informe o e-mail da conta KSI.");
      const redirectTo = Capacitor.isNativePlatform()
        ? KSI_RECOVERY_REDIRECT
        : `${window.location.origin}/`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(targetEmail, { redirectTo });
      if (resetError) throw resetError;
      setNotice("Enviamos um link de recuperação para " + targetEmail + ". Abra o e-mail e siga as instruções para criar uma nova senha. Confira também o spam.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar o e-mail de recuperação.");
    } finally {
      setBusy(false);
    }
  };

  const saveNewPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (newPassword.length < 8) throw new Error("A nova senha precisa ter pelo menos 8 caracteres.");
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      setPassword("");
      setNewPassword("");
      setRecoveryMode(false);
      setNotice("Senha atualizada. Sua conta KSI já está pronta.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a senha.");
    } finally {
      setBusy(false);
    }
  };

  const gateStyle: React.CSSProperties = { minHeight: "100vh", width: "100%", boxSizing: "border-box", display: "grid", placeItems: "center", padding: 24, background: "#050a07", color: "#f2fff6", fontFamily: "system-ui, sans-serif" };
  const cardStyle: React.CSSProperties = { width: "100%", maxWidth: 440, margin: "auto", padding: 24, border: "1px solid #00ff6680", borderRadius: 20, background: "#06100b", color: "#f2fff6", boxShadow: "0 0 35px #00ff6630", boxSizing: "border-box" };
  const labelStyle: React.CSSProperties = { display: "grid", gap: 8, margin: "18px 0", color: "#82ffa7", fontSize: 12, fontWeight: 700 };
  if (!ready) return <main style={gateStyle}><p style={{ color: "#00ff66", fontSize: 16 }}>KSI — Verificando acesso seguro...</p></main>;
  if (recoveryMode) return (
    <main style={gateStyle}>
      <form onSubmit={saveNewPassword} style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "center" }}><img src={ksiLogo} alt="Logo KSI" style={{ width: 104, height: 104, objectFit: "contain" }} /></div>
        <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#9dffb8", fontWeight: 700, letterSpacing: 1.4 }}><ShieldCheck size={20}/> NOVA SENHA KSI</div>
        <p style={{ color: "#b7c9bc", fontSize: 13, lineHeight: 1.6 }}>Defina uma nova senha para sua conta administradora.</p>
        <label style={labelStyle}>NOVA SENHA<input style={fieldStyle} type="password" autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} minLength={8} required /></label>
        {error && <p style={{ color: "#ffb4b4", fontSize: 12, lineHeight: 1.6 }} role="alert">{error}</p>}
        {notice && <p style={{ color: "#9dffb8", fontSize: 12, lineHeight: 1.6 }} role="status">{notice}</p>}
        <button style={buttonStyle} type="submit" disabled={busy}>{busy ? "SALVANDO..." : "SALVAR NOVA SENHA"}</button>
      </form>
    </main>
  );
  if (!session) return (
    <main style={gateStyle}>
      <form onSubmit={signupMode ? signUp : signIn} style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "center" }}><img src={ksiLogo} alt="Logo KSI" style={{ width: 112, height: 112, objectFit: "contain" }} /></div>
        <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#9dffb8", fontWeight: 700, letterSpacing: 1.4 }}><ShieldCheck size={20}/> {signupMode ? "CRIAR CONTA KSI" : "ACESSO AO KSI"}</div>
        <p style={{ color: "#b7c9bc", fontSize: 13, lineHeight: 1.6 }}>{signupMode ? "Crie a conta administradora autorizada para ativar o acesso ao KSI." : "Entre com a conta administradora autorizada."}</p>
        <label style={labelStyle}>E-MAIL<input style={fieldStyle} type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required /></label>
        {!forgotMode && <label style={labelStyle}>SENHA<input style={fieldStyle} type="password" autoComplete={signupMode ? "new-password" : "current-password"} value={password} onChange={event => setPassword(event.target.value)} minLength={signupMode ? 8 : undefined} required /></label>}
        {error && <p style={{ color: "#ffb4b4", fontSize: 12, lineHeight: 1.6 }} role="alert">{error}</p>}
        {notice && <p style={{ color: "#9dffb8", fontSize: 12, lineHeight: 1.6 }} role="status">{notice}</p>}
        {signupMode ? (\n          <>\n            <button style={buttonStyle} type="submit" disabled={busy}>{busy ? "CRIANDO CONTA..." : "CRIAR CONTA"}</button>\n            <button style={{ ...buttonStyle, background: "transparent", borderColor: "#315c40" }} type="button" onClick={() => { setSignupMode(false); setPassword(""); setError(""); setNotice(""); }}>VOLTAR AO LOGIN</button>\n          </>\n        ) : forgotMode ? (
          <>
            <button style={buttonStyle} type="button" disabled={busy} onClick={() => void requestPasswordReset()}>{busy ? "ENVIANDO..." : "ENVIAR LINK DE RECUPERAÇÃO"}</button>
            <button style={{ ...buttonStyle, background: "transparent", borderColor: "#315c40" }} type="button" onClick={() => { setForgotMode(false); setError(""); setNotice(""); }}><ArrowLeft size={14} style={{ verticalAlign: "middle", marginRight: 7 }}/> VOLTAR AO LOGIN</button>
          </>
        ) : (
          <>
            <button style={buttonStyle} type="submit" disabled={busy}>{busy ? "ENTRANDO..." : "ENTRAR"}</button>
            <button style={{ ...buttonStyle, background: "transparent", borderColor: "#315c40", color: "#9dffb8" }} type="button" onClick={() => { setForgotMode(true); setError(""); setNotice(""); }}>ESQUECI MINHA SENHA</button>\n            <button style={{ ...buttonStyle, background: "transparent", borderColor: "#315c40", color: "#9dffb8" }} type="button" onClick={() => { setSignupMode(true); setForgotMode(false); setError(""); setNotice(""); }}>CRIAR CONTA</button>
          </>
        )}
      </form>
    </main>
  );
  return <>{children}</>;
}
