import { Check, ChevronDown, Github } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Props<P extends string> = {
  projects: readonly P[];
  project: P;
  onChange: (project: P) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: boolean;
};

export function ProjectSelector<P extends string>({ projects, project, onChange, open, onOpenChange, disabled = false }: Props<P>) {
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={`Repositório selecionado: ${project}. Trocar repositório`}
        className="flex h-11 w-full min-w-0 max-w-sm items-center gap-2 rounded-sm border border-border bg-background px-3 text-left transition-colors hover:border-steel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Github className="size-4 shrink-0 text-steel" aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="ksi-label text-[10px] text-muted-foreground">Repositório</span>
          <span className="truncate font-mono text-sm text-foreground">{project}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-steel" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[min(20rem,calc(100vw-1.5rem))] rounded-sm">
        <DropdownMenuLabel className="ksi-label text-muted-foreground">Repositórios aceitos pelo executor</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={project} onValueChange={(value) => onChange(value as P)}>
          {projects.map((item) => (
            <DropdownMenuRadioItem key={item} value={item} className="min-h-11 rounded-sm font-mono text-sm [&>span:first-child]:hidden pl-2">
              <span className="flex-1 truncate">{item}</span>
              {item === project && <Check className="size-4 text-foreground" aria-hidden="true" />}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-xs leading-relaxed text-muted-foreground">
          Lista fixa definida no executor. Não é lida do GitHub em tempo real.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
