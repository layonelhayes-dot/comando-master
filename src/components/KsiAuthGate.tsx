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

  if (!ready) return <main className="command-shell min-h-screen grid place-items-center p-6 text-white"><p>Verificando acesso seguro...</p></main>;
  if (!session) return (
    <main className="command-shell min-h-screen grid place-items-center p-6 text-white">
      <form onSubmit={signIn} className="settings-modal w-full max-w-md" style={{ margin: "auto" }}>
        <div className="modal-title"><div><ShieldCheck size={20}/> ACESSO AO KSI</div></div>
        <p className="settings-copy">Entre com a conta administradora autorizada no Supabase.</p>
        <label>E-MAIL<input type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required /></label>
        <label>SENHA<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
        {error && <p className="settings-copy" role="alert">{error}</p>}
        <button className="save-settings" type="submit" disabled={busy}>{busy ? "ENTRANDO..." : "ENTRAR"}</button>
      </form>
    </main>
  );
  return <>{children}</>;
}
