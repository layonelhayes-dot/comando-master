import { Bell, Settings, SquareTerminal, type LucideIcon } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { KSI_MODULES, availabilityLabel, availabilityTag } from "./modules";
import type { View } from "./types";

type NavProps = {
  view: View;
  onSelect: (view: View) => void;
  onOpenAlerts: () => void;
  onOpenSettings: () => void;
  openAlerts: number;
};

function NavItem({
  icon: Icon, label, hint, tag, current, expanded, onClick,
}: {
  icon: LucideIcon; label: string; hint?: string; tag?: string; current?: boolean; expanded: boolean; onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={current ? "page" : undefined}
        aria-label={hint ? `${label}, ${hint}` : label}
        title={expanded ? undefined : hint ? `${label} — ${hint}` : label}
        className={cn(
          "group relative flex min-h-11 w-full items-center gap-3 rounded-sm border border-transparent px-3 text-left text-sm transition-colors",
          "hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          current ? "border-border bg-accent text-foreground" : "text-muted-foreground",
          !expanded && "justify-center px-0",
        )}
      >
        {current && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-0.5 bg-signal" />}
        <Icon className="size-5 shrink-0" aria-hidden="true" />
        {expanded && (
          <>
            <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
            {tag && <span className="rounded-[2px] border border-border px-1.5 py-0.5 font-mono text-[10px] tracking-wider text-muted-foreground">{tag}</span>}
          </>
        )}
      </button>
    </li>
  );
}

function NavList({ view, onSelect, onOpenAlerts, onOpenSettings, openAlerts, expanded }: NavProps & { expanded: boolean }) {
  return (
    <nav aria-label="Navegação da KSI" className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        <ul className="space-y-1">
          <NavItem icon={SquareTerminal} label="Command Center" current={view === "command"} expanded={expanded} onClick={() => onSelect("command")} />
        </ul>
        {expanded ? (
          <p className="ksi-label mb-1 mt-4 px-3 text-[10px] text-muted-foreground">Módulos · sem tela ativa</p>
        ) : (
          <div aria-hidden="true" className="mx-2 my-3 h-px bg-border" />
        )}
        <ul className="space-y-1">
          {KSI_MODULES.map((module) => (
            <NavItem
              key={module.id}
              icon={module.icon}
              label={module.name}
              hint={availabilityLabel[module.availability].toLowerCase()}
              tag={availabilityTag[module.availability]}
              current={view === module.id}
              expanded={expanded}
              onClick={() => onSelect(module.id)}
            />
          ))}
        </ul>
      </div>
      <ul className="space-y-1 border-t border-border p-2">
        <NavItem icon={Bell} label="Alertas" {...(openAlerts > 0 ? { tag: String(openAlerts), hint: `${openAlerts} em aberto` } : {})} expanded={expanded} onClick={onOpenAlerts} />
        <NavItem icon={Settings} label="Configurações" expanded={expanded} onClick={onOpenSettings} />
      </ul>
    </nav>
  );
}

/** Desktop rail: collapses to icons. Hidden below lg, where the drawer is used. */
export function KsiSidebar({ expanded, ...props }: NavProps & { expanded: boolean }) {
  return (
    <aside
      className={cn(
        "hidden shrink-0 flex-col border-r border-border bg-panel transition-[width] duration-200 motion-reduce:transition-none lg:flex",
        expanded ? "w-60" : "w-[3.75rem]",
      )}
    >
      <NavList {...props} expanded={expanded} />
    </aside>
  );
}

/** Phone and tablet drawer. */
export function KsiDrawer({ open, onOpenChange, ...props }: NavProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const closeThen = (action: () => void) => () => { onOpenChange(false); action(); };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="flex w-[min(19rem,88vw)] flex-col gap-0 border-border bg-panel p-0">
        <SheetHeader className="border-b border-border px-4 py-3 text-left">
          <SheetTitle className="font-display text-lg tracking-[0.18em]">KSI</SheetTitle>
          <SheetDescription className="ksi-label text-[10px]">Kinetic Solutions Interface</SheetDescription>
        </SheetHeader>
        <NavList
          {...props}
          expanded
          onSelect={(view) => { onOpenChange(false); props.onSelect(view); }}
          onOpenAlerts={closeThen(props.onOpenAlerts)}
          onOpenSettings={closeThen(props.onOpenSettings)}
        />
      </SheetContent>
    </Sheet>
  );
}
