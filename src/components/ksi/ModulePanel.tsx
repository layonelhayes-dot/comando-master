import { ArrowLeft, Construction } from "lucide-react";
import { availabilityLabel, type KsiModule } from "./modules";

export function ModulePanel({ module, onBack }: { module: KsiModule; onBack: () => void }) {
  const Icon = module.icon;
  return (
    <section aria-labelledby="ksi-module-title" className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 sm:p-6">
      <div className="mx-auto w-full max-w-xl rounded-sm border border-border bg-panel">
        <div aria-hidden="true" className="ksi-hazard-stripes h-1.5 w-full opacity-70" />
        <div className="space-y-5 p-5 sm:p-7">
          <div className="flex items-start gap-4">
            <div className="ksi-chamfer grid size-14 shrink-0 place-items-center bg-panel-raised text-steel">
              <Icon className="size-7" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="ksi-label text-muted-foreground">{module.role}</p>
              <h2 id="ksi-module-title" className="font-display text-2xl font-semibold tracking-wide text-foreground">{module.name}</h2>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-sm border border-border bg-background px-3 py-2.5">
            <Construction className="size-4 shrink-0 text-hazard" aria-hidden="true" />
            <span className="ksi-label text-foreground">Indisponível · {availabilityLabel[module.availability]}</span>
          </div>

          <p className="text-sm leading-relaxed text-muted-foreground">
            Este módulo ainda não tem tela nem ações nesta interface. Nenhuma operação pode ser iniciada daqui e nenhum
            estado dele é consultado.
          </p>
          {module.note && <p className="text-sm leading-relaxed text-muted-foreground">{module.note}</p>}

          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-border bg-panel-raised px-4 text-sm font-medium text-foreground transition-colors hover:border-steel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Voltar ao Command Center
          </button>
        </div>
      </div>
    </section>
  );
}
