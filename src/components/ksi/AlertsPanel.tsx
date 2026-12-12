import { CheckCircle2, CircleAlert, ExternalLink } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { AuditAlert } from "./types";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  alerts: readonly AuditAlert[];
  error: string;
};

export function AlertsPanel({ open, onOpenChange, alerts, error }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-[min(26rem,100vw)] flex-col gap-0 border-border bg-panel p-0 sm:max-w-none">
        <SheetHeader className="border-b border-border px-4 py-3 text-left">
          <SheetTitle className="font-display tracking-wider">Alertas de erros</SheetTitle>
          <SheetDescription className="text-xs">Alertas ativos e histórico · verificação diária às 00:00 (Brasília)</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {error && (
            <p role="alert" className="m-4 border-l-2 border-signal pl-3 text-sm leading-relaxed text-foreground">{error}</p>
          )}
          {!error && alerts.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Nenhum erro registrado até agora.</p>}
          <ul>
            {alerts.map((alert) => {
              const pending = alert.state === "open";
              return (
                <li key={alert.number} className="border-b border-border">
                  <a
                    href={alert.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex flex-col gap-1.5 px-4 py-3 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  >
                    <span className={pending ? "ksi-label flex items-center gap-1.5 text-signal" : "ksi-label flex items-center gap-1.5 text-muted-foreground"}>
                      {pending ? <CircleAlert className="size-3.5" aria-hidden="true" /> : <CheckCircle2 className="size-3.5" aria-hidden="true" />}
                      {pending ? "Pendente" : "Resolvido"}
                    </span>
                    <strong className="text-sm font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">{alert.title}</strong>
                    <span className="text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                      {alert.body.split("\n").filter(Boolean).slice(0, 3).join(" · ").slice(0, 220)}
                    </span>
                    <small className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                      #{alert.number} · {new Date(alert.updatedAt).toLocaleString("pt-BR")}
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </small>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
        <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">Os detalhes completos e o histórico ficam no GitHub.</p>
      </SheetContent>
    </Sheet>
  );
}
