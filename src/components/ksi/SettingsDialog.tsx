import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  executionKey: string;
  onExecutionKeyChange: (value: string) => void;
};

const REQUIREMENTS = [
  { name: "GitHub", requirement: "Requer GITHUB_TOKEN no servidor" },
  { name: "Gemini", requirement: "Requer GEMINI_API_KEY no servidor" },
  { name: "ChatGPT", requirement: "Requer OPENAI_API_KEY no servidor" },
] as const;

export function SettingsDialog({ open, onOpenChange, executionKey, onExecutionKeyChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto rounded-sm border-border bg-panel">
        <DialogHeader className="text-left">
          <DialogTitle className="font-display tracking-wider">Configurações</DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            O executor roda no servidor. Configure COMMAND_CENTER_EXECUTION_KEY, GITHUB_TOKEN, GEMINI_API_KEY e OPENAI_API_KEY nas
            variáveis de ambiente do deploy. A chave abaixo funciona como autorização adicional; os tokens das integrações nunca
            devem ser colados aqui.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <label htmlFor="ksi-execution-key" className="ksi-label text-muted-foreground">Chave de autorização</label>
          <input
            id="ksi-execution-key"
            type="password"
            autoComplete="off"
            value={executionKey}
            onChange={(event) => onExecutionKeyChange(event.target.value)}
            placeholder="Chave COMMAND_CENTER_EXECUTION_KEY"
            className="h-11 w-full rounded-sm border border-input bg-background px-3 text-base text-foreground outline-hidden placeholder:text-muted-foreground focus-visible:border-steel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
        </div>

        <div>
          <p className="ksi-label mb-1 text-muted-foreground">Integrações · estado não verificado por esta tela</p>
          <ul className="divide-y divide-border border-y border-border">
            {REQUIREMENTS.map((item) => (
              <li key={item.name} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2.5 text-sm">
                <span className="font-medium text-foreground">{item.name}</span>
                <span className="text-muted-foreground">{item.requirement}</span>
              </li>
            ))}
          </ul>
        </div>

        <DialogFooter>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="min-h-11 w-full rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Fechar
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
