import { useEffect, useRef } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Message } from "./types";

type Props = {
  messages: readonly Message[];
  thinkingLabel: string | null;
  executingLabel: string | null;
  planReady: boolean;
  isExecuting: boolean;
  project: string;
  onApprove: () => void;
};

function Processing({ label }: { label: string }) {
  return (
    <li role="status" className="w-full max-w-md space-y-2 border-l-2 border-hazard pl-3">
      <p className="ksi-label text-hazard">{label}</p>
      <div className="h-1 overflow-hidden bg-border" aria-hidden="true">
        <div className="ksi-sweep h-full w-1/3 bg-hazard" />
      </div>
    </li>
  );
}

export function ChatHistory({ messages, thinkingLabel, executingLabel, planReady, isExecuting, project, onApprove }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages.length, thinkingLabel, executingLabel, planReady]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label="Histórico da conversa"
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-5"
      >
        <ol className="mx-auto flex w-full max-w-3xl flex-col gap-4">
          {messages.map((message, index) => {
            const isUser = message.role === "user";
            const isError = message.tone === "error";
            return (
              <li
                key={index}
                className={cn(
                  "min-w-0 text-[15px] leading-relaxed",
                  isUser
                    ? "max-w-[88%] self-end rounded-sm border border-border bg-panel-raised px-3.5 py-2.5"
                    : cn("w-full border-l-2 pl-3", isError ? "border-signal" : "border-steel/60"),
                )}
              >
                {isUser ? (
                  <span className="sr-only">Você: </span>
                ) : (
                  <p className={cn("ksi-label mb-1 flex items-center gap-1.5", isError ? "text-signal" : "text-muted-foreground")}>
                    {isError && <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />}
                    {isError && <span className="sr-only">Erro: </span>}
                    {message.agent || "CHATGPT"}
                  </p>
                )}
                <p className="whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">{message.text}</p>
              </li>
            );
          })}
          {thinkingLabel && <Processing label={thinkingLabel} />}
          {executingLabel && <Processing label={executingLabel} />}
        </ol>
      </div>

      {planReady && !isExecuting && (
        <div className="shrink-0 border-t border-border bg-panel px-3 py-2.5 sm:px-5">
          <div className="mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <p className="min-w-0 text-sm leading-snug text-muted-foreground">
              Plano pronto para <span className="font-mono text-foreground">{project}</span>. Aprovar aplica as alterações no repositório.
            </p>
            <button
              type="button"
              onClick={onApprove}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-sm bg-signal px-4 text-sm font-semibold text-signal-foreground transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <ShieldCheck className="size-4" aria-hidden="true" />
              Aprovar e executar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
