import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { redactSensitiveValues } from "@/lib/secret-redaction";

type ChatMessage = { id: string; author_id: string; body: string; created_at: string };

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  const unique = new Map<string, ChatMessage>();
  for (const message of [...current, ...incoming]) unique.set(message.id, message);
  return [...unique.values()]
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .slice(-100);
}

export function KsiSharedChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [userId, setUserId] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const db = supabase as unknown as {
    from: (table: "ksi_chat_messages") => {
      select: (columns: "id,author_id,body,created_at") => {
        order: (column: "created_at" | "id", options?: { ascending?: boolean }) => {
          order: (nextColumn: "created_at" | "id", options?: { ascending?: boolean }) => {
            limit: (count: number) => PromiseLike<{ data: ChatMessage[] | null; error: { message: string } | null }>;
          };
        };
      };
      insert: (row: { author_id: string; body: string }) => {
        select: (columns: "id,author_id,body,created_at") => {
          single: () => PromiseLike<{ data: ChatMessage | null; error: { message: string } | null }>;
        };
      };
    };
  };

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;

    void (async () => {
      try {
        const { data, error: userError } = await supabase.auth.getUser();
        if (userError) throw userError;
        if (!active || !data.user) return;
        setUserId(data.user.id);

        // Subscribe before loading the snapshot; merge/deduplicate to avoid losing
        // messages that arrive while the initial history request is in flight.
        channel = supabase.channel("ksi-shared-team-chat")
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "ksi_chat_messages" }, payload => {
            const next = payload.new as ChatMessage;
            if (active) setMessages(current => mergeMessages(current, [next]));
          }).subscribe();

        const { data: rows, error: readError } = await db.from("ksi_chat_messages")
          .select("id,author_id,body,created_at")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(100);
        if (!active) return;
        if (readError) { setError("Não foi possível carregar o histórico do chat."); return; }
        setMessages(current => mergeMessages(current, ((rows ?? []) as ChatMessage[]).reverse()));
      } catch {
        if (active) setError("Falha ao conectar ao chat compartilhado.");
      }
    })();

    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, []);

  useEffect(() => {
    if (open && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [open, messages]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || busy) return;
    if (redactSensitiveValues(body) !== body) {
      setError("Por segurança, não envie chaves, tokens ou senhas no chat compartilhado. Use a conversa privada do STINGER.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error("Sua sessão expirou.");
      const { data, error: sendError } = await db.from("ksi_chat_messages")
        .insert({ author_id: userData.user.id, body })
        .select("id,author_id,body,created_at").single();
      if (sendError || !data) throw sendError ?? new Error("Mensagem não confirmada.");
      setMessages(current => mergeMessages(current, [data as ChatMessage]));
      setDraft("");
    } catch {
      setError("Não foi possível enviar a mensagem. Verifique sua conexão.");
    } finally {
      setBusy(false);
    }
  };

  return <div className="ksi-shared-chat-launcher" style={open ? { position: "fixed", inset: 0, zIndex: 130, color: "#eaffef", fontFamily: "system-ui,sans-serif", background: "rgba(2,8,4,.985)", padding: "max(12px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom))", display: "flex", flexDirection: "column" } : { position: "fixed", right: 14, bottom: 14, zIndex: 120, color: "#eaffef", fontFamily: "system-ui,sans-serif" }}>
    {open && <section style={{ width: "100%", height: "100%", minHeight: 0, display: "flex", flexDirection: "column", border: "1px solid #00ff6680", borderRadius: 16, background: "rgba(4,15,8,.98)", boxShadow: "0 0 24px #00ff6630", overflow: "hidden", flex: 1 }}>
      <header style={{ padding: "12px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid #00ff6630", color: "#9dffb8", fontWeight: 700, fontSize: 12, letterSpacing: 1 }}>
        <span>CHAT COMPARTILHADO KSI</span><button onClick={() => setOpen(false)} aria-label="Fechar chat" style={{ border: 0, background: "transparent", color: "#baffd0" }}><X size={18}/></button>
      </header>
      <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 9 }}>
        {messages.length === 0 && <p style={{ color: "#89a894", fontSize: 12, textAlign: "center" }}>O espaço da equipe está pronto. Envie a primeira mensagem.</p>}
        {messages.map(message => <article key={message.id} style={{ alignSelf: message.author_id === userId ? "flex-end" : "flex-start", maxWidth: "88%", padding: "8px 11px", borderRadius: 12, background: message.author_id === userId ? "#064323" : "#102218", border: "1px solid #00ff6630" }}>
          <div style={{ color: "#83ffa7", fontSize: 9, marginBottom: 4 }}>{message.author_id === userId ? "VOCÊ" : `MEMBRO · ${message.author_id.slice(0, 8)}`} · {new Date(message.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</div>
          <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 12, lineHeight: 1.5 }}>{redactSensitiveValues(message.body)}</div>
        </article>)}
      </div>
      {error && <p role="alert" style={{ color: "#ffaaaa", fontSize: 10, padding: "0 12px" }}>{error}</p>}
      <form onSubmit={send} style={{ display: "flex", gap: 7, padding: 10, borderTop: "1px solid #00ff6630" }}>
        <input value={draft} onChange={event => setDraft(event.target.value)} maxLength={4000} placeholder="Mensagem para todos..." style={{ minWidth: 0, flex: 1, borderRadius: 9, border: "1px solid #00ff6655", background: "#020704", color: "white", padding: "10px", fontSize: 12 }} />
        <button type="submit" disabled={busy || !draft.trim()} aria-label="Enviar mensagem" style={{ width: 40, borderRadius: 9, border: "1px solid #00ff66", background: "#063817", color: "#caffd7" }}><Send size={16}/></button>
      </form>
    </section>}
    <button onClick={() => setOpen(value => !value)} title={open ? "Fechar chat da equipe" : "Abrir chat da equipe"} aria-label={open ? "Fechar chat da equipe" : "Abrir chat da equipe"} style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto", border: "1px solid #00ff66", borderRadius: 24, padding: "10px 14px", background: "#052512", color: "#caffd7", boxShadow: "0 0 14px #00ff6630", fontSize: 11, fontWeight: 700 }}>
      <MessageCircle size={17}/> <span className="ksi-chat-label">{open ? "FECHAR CHAT" : "CHAT DA EQUIPE"}</span>
    </button>
  </div>;
}
