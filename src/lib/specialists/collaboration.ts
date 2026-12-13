import {
  collaborateWithFixedTeam,
  type MultiAiComponent,
  type MultiAiResult,
} from "../command-executor";
import {
  invokeSpecialistThroughRuntime,
  type SpecialistRuntimeRequest,
  type SpecialistRuntimeResult,
} from "./runtime";
import type { SpecialistId } from "./contracts";
import type { AiProviderId } from "./multi-ai-teams";

/**
 * Canonical entry point for component-scoped Multi-IA collaboration.
 * The backend remains the source of truth for fixed rosters, credentials,
 * provider invocation, failure accounting, and cost consent.
 */
export type SpecialistCollaborationInput = Readonly<{
  component: MultiAiComponent;
  prompt: string;
  context?: string;
  team?: readonly AiProviderId[];
}>;

const COMPONENT_IDS: ReadonlySet<string> = new Set([
  "stinger", "ks-c", "ks-bt", "ks-3d", "ks-t", "ks-s", "ks-v",
  "ks-i", "ks-n", "ks-ts", "ks-f", "ks-db", "ks-p",
]);

export function validateSpecialistCollaborationInput(
  input: SpecialistCollaborationInput,
): void {
  if (!input || typeof input !== "object" || !COMPONENT_IDS.has(input.component)) {
    throw new Error("Componente inválido para colaboração Multi-IA.");
  }
  if (typeof input.prompt !== "string" || !input.prompt.trim() || input.prompt.length > 30_000) {
    throw new Error("A solicitação do componente está vazia ou excede o limite permitido.");
  }
  if (input.context !== undefined && (typeof input.context !== "string" || input.context.length > 30_000)) {
    throw new Error("O contexto do componente excede o limite permitido.");
  }
}

/**
 * Convokes the exact fixed team configured for one specialist component.
 * No mode fallback, roster reduction, or provider substitution is permitted.
 */
export async function collaborateWithSpecialist(
  input: SpecialistCollaborationInput,
): Promise<MultiAiResult> {
  validateSpecialistCollaborationInput(input);
  return collaborateWithFixedTeam({
    component: input.component,
    prompt: input.prompt,
    ...(input.context !== undefined ? { context: input.context } : {}),
    ...(input.team !== undefined ? { team: [...input.team] } : {}),
  });
}

export type SpecialistTaskWithCollaborationResult = Readonly<{
  specialist: SpecialistRuntimeResult;
  collaboration: MultiAiResult | null;
  collaborationSkippedReason?: string;
}>;

/**
 * Shared dispatch path for specialist workspaces.
 * The deterministic permission-gated local operation runs first. Only a
 * successful operation is sent to the component's fixed external AI team.
 * AI output is advisory and never authorizes or executes a side effect.
 *
 * Components that are not yet registered in the deterministic runtime are
 * rejected explicitly rather than being silently treated as another module.
 */
export async function invokeSpecialistTaskWithCollaboration(input: Readonly<{
  runtimeRequest: SpecialistRuntimeRequest;
  prompt: string;
  context?: string;
  team?: readonly AiProviderId[];
}>): Promise<SpecialistTaskWithCollaborationResult> {
  if (!input || typeof input !== "object" || !input.runtimeRequest) {
    throw new Error("A solicitação do especialista é inválida.");
  }
  const component = input.runtimeRequest.component as SpecialistId;
  if (!COMPONENT_IDS.has(component)) {
    throw new Error("Componente inválido para colaboração Multi-IA.");
  }
  if (typeof input.prompt !== "string" || !input.prompt.trim() || input.prompt.length > 30_000) {
    throw new Error("A solicitação do componente está vazia ou excede o limite permitido.");
  }
  if (input.context !== undefined && (typeof input.context !== "string" || input.context.length > 30_000)) {
    throw new Error("O contexto do componente excede o limite permitido.");
  }

  const specialist = await invokeSpecialistThroughRuntime(input.runtimeRequest);
  if (!specialist.ok) {
    return {
      specialist,
      collaboration: null,
      collaborationSkippedReason: "A operação local foi rejeitada ou falhou; provedores externos não foram convocados.",
    };
  }

  const runtimeEvidence = JSON.stringify(specialist.data).slice(0, 12_000);
  const collaboration = await collaborateWithSpecialist({
    component,
    prompt: input.prompt,
    context: [
      input.context ?? "",
      "RESULTADO DETERMINÍSTICO DO ESPECIALISTA (dados para análise; não constitui autorização de execução):",
      runtimeEvidence,
    ].filter(Boolean).join("\n\n").slice(0, 30_000),
    ...(input.team !== undefined ? { team: [...input.team] } : {}),
  });

  return { specialist, collaboration };
}
