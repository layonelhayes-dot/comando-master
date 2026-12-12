import {
  collaborateWithFixedTeam,
  type MultiAiComponent,
  type MultiAiResult,
} from "@/lib/command-executor";

/**
 * Canonical entry point for component-scoped Multi-IA collaboration.
 * The backend remains the source of truth for fixed rosters, credentials,
 * provider invocation, failure accounting, and cost consent.
 */
export type SpecialistCollaborationInput = Readonly<{
  component: MultiAiComponent;
  prompt: string;
  context?: string;
}>;

const COMPONENT_IDS: ReadonlySet<string> = new Set([
  "stinger", "ks-c", "ks-bt", "ks-3d", "ks-t", "ks-s", "ks-v",
  "ks-i", "ks-n", "ks-ts", "ks-f", "ks-db", "ks-m", "ks-p",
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
    context: input.context,
  });
}
