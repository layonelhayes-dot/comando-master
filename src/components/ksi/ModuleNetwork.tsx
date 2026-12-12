import { Check, Loader2, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

const NODES = [
  { id: "GEMINI", x: 500, y: 120, label: "GEMINI" },
  { id: "LOVABLE", x: 170, y: 310, label: "LOVABLE" },
  { id: "CHATGPT", x: 830, y: 310, label: "CHATGPT" },
  { id: "SUPABASE", x: 290, y: 670, label: "SUPABASE" },
  { id: "GITHUB", x: 710, y: 670, label: "GITHUB" },
] as const;

const WIDTH = 1000;
const HEIGHT = 820;
const CENTER = { x: 500, y: 410 };

const PAIRS: ReadonlyArray<readonly [number, number]> = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]];

const LOGOS: Record<string, { src: string; alt: string }> = {
  GEMINI: { src: "https://cdn.simpleicons.org/googlegemini/D5D9DE", alt: "Google Gemini" },
  LOVABLE: { src: "https://lovable.dev/favicon.svg", alt: "Lovable" },
  SUPABASE: { src: "https://cdn.simpleicons.org/supabase/D5D9DE", alt: "Supabase" },
  GITHUB: { src: "https://cdn.simpleicons.org/github/D5D9DE", alt: "GitHub" },
};

function NodeIcon({ id }: { id: string }) {
  if (id === "CHATGPT") {
    return (
      <svg className="size-[46%]" viewBox="0 0 24 24" role="img" aria-label="ChatGPT" xmlns="http://www.w3.org/2000/svg">
        <path fill="currentColor" d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.499 4.499 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7662.7662 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813z" />
      </svg>
    );
  }
  const logo = LOGOS[id];
  if (!logo) return null;
  return <img className={cn("size-[46%] object-contain", id === "LOVABLE" && "grayscale")} src={logo.src} alt={logo.alt} loading="lazy" decoding="async" width={42} height={42} />;
}

type NodeState = "inactive" | "active" | "running";

const stateLabel: Record<NodeState, string> = {
  inactive: "inativo",
  active: "em uso neste modo",
  running: "em execução",
};

type Props = {
  activeAgents: readonly string[];
  isExecuting: boolean;
  planReady: boolean;
  approved: boolean;
  onApprove: () => void;
};

export function ModuleNetwork({ activeAgents, isExecuting, planReady, approved, onApprove }: Props) {
  const stateOf = (id: string): NodeState => (activeAgents.includes(id) ? (isExecuting ? "running" : "active") : "inactive");
  const confirmLabel = isExecuting ? "Executando" : planReady ? "Aprovar" : approved ? "Concluído" : "Sem plano";

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-3">
      <div className="relative mx-auto aspect-[1000/820] max-h-full w-full max-w-[34rem]">
        <svg className="absolute inset-0 size-full" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
          {PAIRS.map(([a, b], index) => {
            const from = NODES[a]!;
            const to = NODES[b]!;
            const linked = activeAgents.includes(from.id) || activeAgents.includes(to.id);
            return (
              <line
                key={index}
                x1={from.x} y1={from.y} x2={to.x} y2={to.y}
                vectorEffect="non-scaling-stroke"
                className={cn(
                  linked && isExecuting ? "ksi-dash-run stroke-hazard" : linked ? "stroke-steel/70" : "stroke-border",
                )}
                strokeWidth={linked ? 1.5 : 1}
                {...(linked && isExecuting ? { strokeDasharray: "10 8" } : {})}
              />
            );
          })}
        </svg>

        <ul aria-label="Rede de módulos">
          {NODES.map((node) => {
            const state = stateOf(node.id);
            return (
              <li
                key={node.id}
                aria-label={`${node.label}: ${stateLabel[state]}`}
                className="absolute flex w-[21%] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
                style={{ left: `${(node.x / WIDTH) * 100}%`, top: `${(node.y / HEIGHT) * 100}%` }}
              >
                <div
                  className={cn(
                    "ksi-chamfer relative aspect-square w-[74%] p-px",
                    state === "inactive" && "bg-border",
                    state === "active" && "bg-steel",
                    state === "running" && "bg-hazard",
                  )}
                >
                  <div
                    className={cn(
                      "ksi-chamfer grid size-full place-items-center text-foreground",
                      state === "inactive" ? "bg-panel [&>*]:opacity-35" : "bg-panel-raised",
                    )}
                  >
                    <NodeIcon id={node.id} />
                  </div>
                  {state !== "inactive" && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute bottom-1 right-1 size-1.5 rounded-[1px] sm:size-2",
                        state === "running" ? "animate-pulse bg-hazard motion-reduce:animate-none" : "bg-foreground",
                      )}
                    />
                  )}
                </div>
                <span className={cn("ksi-label text-[9px] sm:text-[11px]", state === "inactive" ? "text-muted-foreground" : "text-foreground")}>{node.label}</span>
              </li>
            );
          })}
        </ul>

        <div
          className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
          style={{ left: `${(CENTER.x / WIDTH) * 100}%`, top: `${(CENTER.y / HEIGHT) * 100}%` }}
        >
          <button
            type="button"
            disabled={!planReady || isExecuting}
            onClick={onApprove}
            aria-label={planReady ? "Aprovar e executar o plano" : isExecuting ? "Execução em andamento" : "Aprovar e executar: nenhum plano pronto"}
            className={cn(
              "grid size-16 place-items-center rounded-sm border-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring sm:size-20",
              "disabled:cursor-not-allowed",
              isExecuting
                ? "border-hazard bg-panel-raised text-hazard"
                : planReady
                  ? "ksi-attention border-signal bg-signal text-signal-foreground hover:brightness-110"
                  : approved
                    ? "border-steel bg-panel-raised text-foreground"
                    : "border-border bg-panel text-muted-foreground",
            )}
          >
            {isExecuting ? <Loader2 className="size-7 animate-spin motion-reduce:animate-none sm:size-9" aria-hidden="true" /> : approved && !planReady ? <Check className="size-7 sm:size-9" aria-hidden="true" /> : <ShieldCheck className="size-7 sm:size-9" aria-hidden="true" />}
          </button>
          <span className="ksi-label text-[9px] text-muted-foreground sm:text-[11px]">{confirmLabel}</span>
        </div>
      </div>

      <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legenda">
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[1px] border border-border bg-panel" />Inativo</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[1px] bg-foreground" />Em uso no modo</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-[1px] bg-hazard" />Em execução</li>
      </ul>
      <p className="max-w-sm text-center text-xs leading-relaxed text-muted-foreground">
        O destaque indica os módulos usados pelo modo escolhido. Não é uma verificação de conexão.
      </p>
    </div>
  );
}
