import { useEffect, useRef } from "react";
import { BarChart3, ListChecks, MessageCircle, Mic, Paperclip, Plus, Send, Sparkles, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { MODES, type Mode } from "./types";

const modeIcon: Record<Mode, LucideIcon> = {
  Conversar: MessageCircle,
  Analisar: BarChart3,
  Criar: Sparkles,
  Planejar: ListChecks,
};

const modeHint: Record<Mode, string> = {
  Conversar: "Motor de conversa ainda não conectado: a resposta é um texto fixo. Não altera arquivos.",
  Analisar: "Lê o repositório e devolve um relatório. Não altera arquivos.",
  Criar: "Analisa a ideia e prepara um plano. Nada é alterado antes da sua aprovação.",
  Planejar: "Indisponível: o fluxo de planejamento ainda não foi implementado. Nada é enviado.",
};

type Props = {
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  draft: string;
  onDraftChange: (value: string) => void;
  attachments: readonly string[];
  onAttach: (names: string[]) => void;
  onSend: () => void;
  onMic: () => void;
};

export function Composer({ mode, onModeChange, draft, onDraftChange, attachments, onAttach, onSend, onMic }: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const unavailable = mode === "Planejar";
  const canSend = !unavailable && (draft.trim().length > 0 || attachments.length > 0);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 136)}px`;
  }, [draft]);

  const controlClass =
    "grid size-11 shrink-0 place-items-center rounded-sm text-steel transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-5";

  return (
    <form
      aria-label="Compositor"
      onSubmit={(event) => { event.preventDefault(); if (canSend) onSend(); }}
      className="ksi-brushed relative z-10 shrink-0 border-t border-border bg-panel px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 sm:px-5"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
        <div role="group" aria-label="Modo" className="grid grid-cols-4 gap-1 rounded-sm border border-border bg-background p-1">
          {MODES.map((item) => {
            const Icon = modeIcon[item];
            const selected = item === mode;
            return (
              <button
                key={item}
                type="button"
                aria-pressed={selected}
                onClick={() => onModeChange(item)}
                className={cn(
                  "flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-[2px] px-1 text-[13px] font-medium transition-colors",
                  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  selected ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                <Icon className="hidden size-4 shrink-0 min-[400px]:block" aria-hidden="true" />
                <span className="truncate">{item}</span>
              </button>
            );
          })}
        </div>

        <p id="ksi-mode-hint" className={cn("text-xs leading-snug", unavailable ? "text-hazard" : "text-muted-foreground")}>{modeHint[mode]}</p>

        {attachments.length > 0 && (
          <div className="flex items-start gap-2">
            <ul aria-label="Anexos" className="flex min-w-0 flex-1 flex-wrap gap-1.5">
              {attachments.map((name, index) => (
                <li key={`${name}-${index}`} className="flex min-w-0 max-w-full items-center gap-1.5 rounded-sm border border-border bg-background px-2 py-1 font-mono text-xs text-foreground">
                  <Paperclip className="size-3 shrink-0 text-steel" aria-hidden="true" />
                  <span className="truncate">{name}</span>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => onAttach([])} aria-label="Remover anexos" title="Remover anexos" className={cn(controlClass, "size-8 border border-border [&_svg]:size-4")}>
              <X />
            </button>
          </div>
        )}

        <div className="flex items-end gap-1 rounded-sm border border-input bg-background p-1 focus-within:border-steel">
          <label className={cn(controlClass, "relative cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring")} title="Anexar arquivos">
            <Plus aria-hidden="true" />
            <span className="sr-only">Anexar arquivos</span>
            <input
              type="file"
              multiple
              className="sr-only"
              accept=".json,.sql,.ts,.tsx,.js,.jsx,.png,.jpg,.jpeg,.webp,.pdf"
              onChange={(event) => { onAttach(Array.from(event.target.files || []).map((file) => file.name)); event.target.value = ""; }}
            />
          </label>
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); if (canSend) onSend(); } }}
            placeholder={unavailable ? "Planejar ainda não está disponível" : "Escrever..."}
            aria-label="Mensagem"
            aria-describedby="ksi-mode-hint"
            rows={1}
            className="min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-base leading-6 text-foreground outline-hidden placeholder:text-muted-foreground"
          />
          <button type="button" onClick={onMic} aria-label="Entrada por voz (indisponível)" title="Entrada por voz (indisponível)" className={cn(controlClass, "text-muted-foreground")}>
            <Mic />
          </button>
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Enviar"
            title={unavailable ? "Envio indisponível no modo Planejar" : "Enviar"}
            className="grid size-11 shrink-0 place-items-center rounded-sm bg-primary text-primary-foreground transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground [&_svg]:size-5"
          >
            <Send />
          </button>
        </div>
      </div>
    </form>
  );
}
