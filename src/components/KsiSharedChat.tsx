import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type ChatMessage = { id: string; author_id: string; body: string; created_at: string };

export function KsiSharedChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [userId, setUserId] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const db = supabase as any;

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void supabase.auth.getUser().then(async ({ data }) => {
      if (!active || !data.user) return;
      setUserId(data.user.id);
      const { data: rows, error: readError } = await db.from("ksi_chat_messages")
        .select("id,author_id,body,created_at").order("created_at", { ascending: true }).limit(100);
      if (!active) return;
      if (readError) { setError("Não foi possível carregar o histórico do chat."); return; }
      setMessages((rows ?? []) as ChatMessage[]);
      channel = supabase.channel("ksi-shared-team-chat")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "ksi_chat_messages" }, payload => {
          const next = payload.new as ChatMessage;
          if (active) setMessages(current => current.some(item => item.id === next.id) ? current : [...current, next].slice(-100));
        }).subscribe();
    }).catch(() => { if (active) setError("Falha ao conectar ao chat compartilhado."); });
    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, []);

  useEffect(() => {
    if (open && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [open, messages]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true); setError("");
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) { setError("Sua sessão expirou."); setBusy(false); return; }
    const { data, error: sendError } = await db.from("ksi_chat_messages")
      .insert({ author_id: userData.user.id, body }).select("id,author_id,body,created_at").single();
    if (sendError) setError("Não foi possível enviar a mensagem. Verifique sua conexão.");
    else {
      setMessages(current => current.some(item => item.id === data.id) ? current : [...current, data as ChatMessage].slice(-100));
      setDraft("");
    }
    setBusy(false);
  };

  return <div style={{ position: "fixed", right: 14, bottom: 14, zIndex: 120, color: "#eaffef", fontFamily: "system-ui,sans-serif" }}>
    {open && <section style={{ width: "min(360px, calc(100vw - 28px))", height: "min(440px, calc(100dvh - 100px))", display: "flex", flexDirection: "column", border: "1px solid #00ff6680", borderRadius: 16, background: "rgba(4,15,8,.98)", boxShadow: "0 0 24px #00ff6630", overflow: "hidden", marginBottom: 10 }}>
      <header style={{ padding: "12px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid #00ff6630", color: "#9dffb8", fontWeight: 700, fontSize: 12, letterSpacing: 1 }}>
        <span>CHAT COMPARTILHADO KSI</span><button onClick={() => setOpen(false)} aria-label="Fechar chat" style={{ border: 0, background: "transparent", color: "#baffd0" }}><X size={18}/></button>
      </header>
      <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 9 }}>
        {messages.length === 0 && <p style={{ color: "#89a894", fontSize: 12, textAlign: "center" }}>O espaço da equipe está pronto. Envie a primeira mensagem.</p>}
        {messages.map(message => <article key={message.id} style={{ alignSelf: message.author_id === userId ? "flex-end" : "flex-start", maxWidth: "88%", padding: "8px 11px", borderRadius: 12, background: message.author_id === userId ? "#064323" : "#102218", border: "1px solid #00ff6630" }}>
          <div style={{ color: "#83ffa7", fontSize: 9, marginBottom: 4 }}>{message.author_id === userId ? "VOCÊ" : `MEMBRO · ${message.author_id.slice(0, 8)}`} · {new Date(message.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</div>
          <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 12, lineHeight: 1.5 }}>{message.body}</div>
        </article>)}
      </div>
      {error && <p role="alert" style={{ color: "#ffaaaa", fontSize: 10, padding: "0 12px" }}>{error}</p>}
      <form onSubmit={send} style={{ display: "flex", gap: 7, padding: 10, borderTop: "1px solid #00ff6630" }}>
        <input value={draft} onChange={event => setDraft(event.target.value)} maxLength={4000} placeholder="Mensagem para todos..." style={{ minWidth: 0, flex: 1, borderRadius: 9, border: "1px solid #00ff6655", background: "#020704", color: "white", padding: "10px", fontSize: 12 }} />
        <button type="submit" disabled={busy || !draft.trim()} aria-label="Enviar mensagem" style={{ width: 40, borderRadius: 9, border: "1px solid #00ff66", background: "#063817", color: "#caffd7" }}><Send size={16}/></button>
      </form>
    </section>}
    <button onClick={() => setOpen(value => !value)} style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto", border: "1px solid #00ff66", borderRadius: 24, padding: "10px 14px", background: "#052512", color: "#caffd7", boxShadow: "0 0 14px #00ff6630", fontSize: 11, fontWeight: 700 }}>
      <MessageCircle size={17}/> {open ? "FECHAR CHAT" : "CHAT DA EQUIPE"}
    </button>
  </div>;
}
