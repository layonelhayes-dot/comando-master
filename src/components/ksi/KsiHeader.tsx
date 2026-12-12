import type { ReactNode } from "react";
import { Bell, Menu, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconButton } from "./IconButton";
import type { SystemStatus } from "./types";

const toneDot: Record<SystemStatus["tone"], string> = {
  idle: "bg-steel",
  busy: "bg-hazard animate-pulse motion-reduce:animate-none",
  warn: "bg-hazard",
  error: "bg-signal",
};

export function StatusChip({ status }: { status: SystemStatus }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-11 min-w-0 shrink-0 items-center gap-2 rounded-sm border border-border bg-panel px-3"
    >
      <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-[1px]", toneDot[status.tone])} />
      <span className="ksi-label truncate text-foreground">{status.label}</span>
    </div>
  );
}

type Props = {
  status: SystemStatus;
  openAlerts: number;
  navExpanded: boolean;
  onToggleNav: () => void;
  onOpenAlerts: () => void;
  onOpenSettings: () => void;
  children: ReactNode;
};

export function KsiHeader({ status, openAlerts, navExpanded, onToggleNav, onOpenAlerts, onOpenSettings, children }: Props) {
  return (
    <header className="ksi-brushed relative z-20 shrink-0 border-b border-border bg-panel pt-[env(safe-area-inset-top)]">
      <div className="flex items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
        <IconButton label="Abrir ou recolher o menu" aria-expanded={navExpanded} onClick={onToggleNav}>
          <Menu />
        </IconButton>

        {/* Reserved slot for the transparent Stinger logo: no logo asset exists in this project yet. */}
        <div
          data-slot="ksi-logo"
          aria-hidden="true"
          className="ksi-chamfer hidden size-11 shrink-0 border border-dashed border-border bg-background/60 min-[380px]:block"
        />

        <h1 className="flex min-w-0 flex-1 flex-col leading-none sm:flex-row sm:items-baseline sm:gap-2" aria-label="KSI — Kinetic Solutions Interface">
          <span className="font-display text-xl font-bold tracking-[0.18em] text-foreground sm:text-2xl">KSI</span>
          <span aria-hidden="true" className="hidden text-steel sm:inline">—</span>
          <span className="ksi-label mt-1 truncate text-muted-foreground sm:mt-0 sm:text-xs">Kinetic Solutions Interface</span>
        </h1>

        <IconButton label={openAlerts > 0 ? `Alertas da auditoria automática: ${openAlerts} em aberto` : "Alertas da auditoria automática"} onClick={onOpenAlerts}>
          <Bell />
          {openAlerts > 0 && (
            <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-sm bg-signal px-1 font-mono text-[11px] font-semibold text-signal-foreground">
              {openAlerts}
            </span>
          )}
        </IconButton>
        <IconButton label="Configurações" onClick={onOpenSettings}>
          <Settings />
        </IconButton>
      </div>

      <div className="flex items-center gap-2 border-t border-border/60 px-3 py-2 sm:px-4">
        <div className="min-w-0 flex-1">{children}</div>
        <StatusChip status={status} />
      </div>

      <div
        aria-hidden="true"
        className={cn("h-1 w-full", status.tone === "busy" ? "ksi-hazard-stripes ksi-stripes-run" : status.tone === "error" ? "bg-signal" : "bg-border")}
      />
    </header>
  );
}
