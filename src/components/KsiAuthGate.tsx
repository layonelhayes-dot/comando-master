import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Session } from "@supabase/supabase-js";

const ADMIN_EMAIL = "Layo.hayes@gmail.com";

export function KsiAuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState(ADMIN_EMAIL);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};

    try {
      const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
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
    };
  }, []);

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) throw signInError;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível entrar.");
    } finally {
      setBusy(false);
    }
  };

  const gateStyle: React.CSSProperties = { minHeight: "100vh", width: "100%", boxSizing: "border-box", display: "grid", placeItems: "center", padding: 24, background: "#050a07", color: "#f2fff6", fontFamily: "system-ui, sans-serif" };
  if (!ready) return <main style={gateStyle}><p style={{ color: "#00ff66", fontSize: 16 }}>KSI — Verificando acesso seguro...</p></main>;
  if (!session) return (
    <main style={gateStyle}>
      <form onSubmit={signIn} style={{ width: "100%", maxWidth: 440, margin: "auto", padding: 24, border: "1px solid #00ff6680", borderRadius: 20, background: "#06100b", color: "#f2fff6", boxShadow: "0 0 35px #00ff6630", boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#9dffb8", fontWeight: 700, letterSpacing: 1.4 }}><ShieldCheck size={20}/> ACESSO AO KSI</div>
        <p style={{ color: "#b7c9bc", fontSize: 13, lineHeight: 1.6 }}>Entre com a conta administradora autorizada no Supabase.</p>
        <label style={{ display: "grid", gap: 8, margin: "18px 0", color: "#82ffa7", fontSize: 12, fontWeight: 700 }}>E-MAIL<input style={{ width: "100%", boxSizing: "border-box", padding: 13, borderRadius: 9, border: "1px solid #00ff6655", background: "#020704", color: "#fff", fontSize: 16 }} type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required /></label>
        <label style={{ display: "grid", gap: 8, margin: "18px 0", color: "#82ffa7", fontSize: 12, fontWeight: 700 }}>SENHA<input style={{ width: "100%", boxSizing: "border-box", padding: 13, borderRadius: 9, border: "1px solid #00ff6655", background: "#020704", color: "#fff", fontSize: 16 }} type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
        {error && <p style={{ color: "#ffb4b4", fontSize: 12, lineHeight: 1.6 }} role="alert">{error}</p>}
        <button style={{ marginTop: 18, width: "100%", padding: 13, borderRadius: 10, border: "1px solid #00ff66", background: "#063817", color: "#caffd7", fontWeight: 700, letterSpacing: 1, fontSize: 13 }} type="submit" disabled={busy}>{busy ? "ENTRANDO..." : "ENTRAR"}</button>
      </form>
    </main>
  );
  return <>{children}</>;
}
