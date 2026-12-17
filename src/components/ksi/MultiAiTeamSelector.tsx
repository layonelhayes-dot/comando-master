import type { AiProviderId } from "@/lib/specialists/multi-ai-teams";
import { AI_PROVIDER_IDS, AI_PROVIDER_LABELS } from "@/lib/specialists/multi-ai-teams";

type Props = Readonly<{
  team: readonly AiProviderId[];
  onChange: (team: AiProviderId[]) => void;
  label: string;
  disabled?: boolean;
}>;

/** Explicit roster editor: selected providers are mandatory and never silently replaced. */
export function MultiAiTeamSelector({ team, onChange, label, disabled = false }: Props) {
  return (
    <fieldset className="space-y-2 rounded-lg border border-border/70 p-3" disabled={disabled}>
      <legend className="px-1 text-xs font-semibold">{label}</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
        {AI_PROVIDER_IDS.map(provider => {
          const checked = team.includes(provider);
          const wouldRemoveLast = checked && team.length <= 1;
          return (
            <label key={provider} className="flex min-w-0 items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled || wouldRemoveLast}
                onChange={event => {
                  const next = event.target.checked
                    ? [...team, provider]
                    : team.filter(item => item !== provider);
                  if (next.length > 0) onChange(next);
                }}
              />
              <span>{AI_PROVIDER_LABELS[provider]}</span>
            </label>
          );
        })}
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        {team.length} de {AI_PROVIDER_IDS.length} modelos obrigatórios. Falhas serão registradas; nenhum modelo selecionado será omitido ou substituído.
      </p>
    </fieldset>
  );
}
