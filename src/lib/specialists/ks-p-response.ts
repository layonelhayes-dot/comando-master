import { validatePhantomAuthorization, type PhantomAuthorization } from "./ks-p";

export type PhantomIncidentType =
  | "suspicious-authentication"
  | "credential-compromise"
  | "integrity-drift"
  | "malware-indicator"
  | "data-exposure"
  | "service-disruption";

export type PhantomResponseStep = Readonly<{
  id: string;
  action: "preserve-evidence" | "review-authentication" | "revoke-session" | "rotate-credential"
    | "isolate-asset" | "inspect-integrity" | "contain-exposure" | "restore-verified-backup"
    | "notify-owner" | "validate-recovery";
  title: string;
  rationale: string;
  impact: "low" | "medium" | "high";
  approvalRequired: boolean;
  execution: "not-executed";
}>;

export type PhantomResponsePlan = Readonly<{
  planId: string;
  incidentId: string;
  assetId: string;
  authorizationId: string;
  incidentType: PhantomIncidentType;
  priority: "low" | "medium" | "high" | "critical";
  steps: readonly PhantomResponseStep[];
  approvalsRequired: readonly string[];
  executionEnabled: false;
  networkAccessed: false;
  targetModified: false;
  notice: string;
}>;

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;
const INCIDENTS = new Set<PhantomIncidentType>([
  "suspicious-authentication", "credential-compromise", "integrity-drift",
  "malware-indicator", "data-exposure", "service-disruption",
]);

const PLAYBOOKS: Record<PhantomIncidentType, readonly Omit<PhantomResponseStep, "id" | "execution">[]> = {
  "suspicious-authentication": [
    { action: "preserve-evidence", title: "Preservar evidências de autenticação", rationale: "Guardar registros relevantes antes de qualquer contenção.", impact: "low", approvalRequired: false },
    { action: "review-authentication", title: "Revisar sessões e eventos de autenticação", rationale: "Confirmar origem, sequência e legitimidade dos acessos.", impact: "low", approvalRequired: false },
    { action: "revoke-session", title: "Avaliar revogação de sessões suspeitas", rationale: "Reduzir risco de persistência após confirmação do incidente.", impact: "medium", approvalRequired: true },
    { action: "notify-owner", title: "Notificar o responsável pelo ativo", rationale: "Garantir decisão humana e comunicação rastreável.", impact: "low", approvalRequired: false },
  ],
  "credential-compromise": [
    { action: "preserve-evidence", title: "Preservar evidências da exposição", rationale: "Registrar origem, horário e escopo sem copiar segredos para o relatório.", impact: "low", approvalRequired: false },
    { action: "revoke-session", title: "Avaliar revogação de sessões", rationale: "Interromper sessões potencialmente comprometidas após aprovação.", impact: "medium", approvalRequired: true },
    { action: "rotate-credential", title: "Planejar rotação da credencial", rationale: "Substituir a credencial por canal seguro e atualizar dependências.", impact: "high", approvalRequired: true },
    { action: "validate-recovery", title: "Validar serviços após a rotação", rationale: "Confirmar que integrações legítimas continuam operando.", impact: "medium", approvalRequired: true },
  ],
  "integrity-drift": [
    { action: "preserve-evidence", title: "Preservar hashes e metadados", rationale: "Manter referência verificável do estado observado.", impact: "low", approvalRequired: false },
    { action: "inspect-integrity", title: "Comparar com baseline confiável", rationale: "Identificar arquivos e configurações divergentes.", impact: "low", approvalRequired: false },
    { action: "isolate-asset", title: "Avaliar isolamento do ativo", rationale: "Conter possível propagação; impacto operacional exige aprovação.", impact: "high", approvalRequired: true },
    { action: "restore-verified-backup", title: "Planejar restauração de backup verificado", rationale: "Restaurar somente após validação de integridade e autorização.", impact: "high", approvalRequired: true },
  ],
  "malware-indicator": [
    { action: "preserve-evidence", title: "Preservar indicadores e evidências", rationale: "Registrar hashes, alertas e contexto sem executar amostras.", impact: "low", approvalRequired: false },
    { action: "isolate-asset", title: "Avaliar isolamento do ativo", rationale: "Reduzir possível propagação somente após decisão autorizada.", impact: "high", approvalRequired: true },
    { action: "inspect-integrity", title: "Inspecionar integridade e persistência", rationale: "Verificar alterações por ferramentas defensivas aprovadas.", impact: "medium", approvalRequired: true },
    { action: "restore-verified-backup", title: "Planejar recuperação controlada", rationale: "Usar backup verificado após erradicação e aprovação.", impact: "high", approvalRequired: true },
  ],
  "data-exposure": [
    { action: "preserve-evidence", title: "Preservar evidências da exposição", rationale: "Registrar escopo e período sem duplicar dados sensíveis.", impact: "low", approvalRequired: false },
    { action: "contain-exposure", title: "Planejar contenção da exposição", rationale: "Restringir o caminho de exposição somente após aprovação.", impact: "high", approvalRequired: true },
    { action: "notify-owner", title: "Notificar o responsável e a área competente", rationale: "Permitir avaliação de obrigações contratuais e legais.", impact: "low", approvalRequired: false },
    { action: "validate-recovery", title: "Validar controles após contenção", rationale: "Confirmar que o acesso indevido foi interrompido.", impact: "medium", approvalRequired: true },
  ],
  "service-disruption": [
    { action: "preserve-evidence", title: "Preservar métricas e registros", rationale: "Evitar perda de contexto durante a recuperação.", impact: "low", approvalRequired: false },
    { action: "inspect-integrity", title: "Verificar integridade da configuração", rationale: "Separar falha operacional de alteração suspeita.", impact: "low", approvalRequired: false },
    { action: "restore-verified-backup", title: "Avaliar rollback ou restauração", rationale: "Executar somente com backup verificado e aprovação.", impact: "high", approvalRequired: true },
    { action: "validate-recovery", title: "Validar disponibilidade e integridade", rationale: "Confirmar recuperação antes de encerrar o incidente.", impact: "medium", approvalRequired: true },
  ],
};

function safeIdentifier(value: unknown): value is string {
  return typeof value === "string" && SAFE_ID.test(value);
}

/** Creates a human-reviewed incident response plan. It never performs containment or recovery. */
export function createPhantomResponsePlan(input: {
  authorization: PhantomAuthorization;
  planId: string;
  incidentId: string;
  assetId: string;
  incidentType: PhantomIncidentType;
  priority: "low" | "medium" | "high" | "critical";
  now?: number;
}): PhantomResponsePlan {
  if (!input || typeof input !== "object") throw new Error("A response plan input is required.");
  if (!safeIdentifier(input.planId) || !safeIdentifier(input.incidentId) || !safeIdentifier(input.assetId)) {
    throw new Error("Plan, incident and asset identifiers must be safe and bounded.");
  }
  if (!INCIDENTS.has(input.incidentType) || !["low", "medium", "high", "critical"].includes(input.priority)) {
    throw new Error("Unsupported incident type or priority.");
  }
  const validation = validatePhantomAuthorization(input.authorization, input.now);
  if (!validation.valid || !validation.active) throw new Error("An active, structurally valid authorization is required.");
  if (!input.authorization.targetAssetIds.includes(input.assetId)
    || input.authorization.excludedAssetIds.includes(input.assetId)) {
    throw new Error("Incident asset is outside the exact authorized scope.");
  }
  if (!input.authorization.allowedTechniques.includes("incident-tabletop")) {
    throw new Error("Incident tabletop planning is not explicitly authorized.");
  }
  const steps = PLAYBOOKS[input.incidentType].map((step, index) => Object.freeze({
    ...step,
    id: `step-${String(index + 1).padStart(2, "0")}`,
    execution: "not-executed" as const,
  }));
  const approvalsRequired = steps.filter(step => step.approvalRequired).map(step => step.id);
  return Object.freeze({
    planId: input.planId,
    incidentId: input.incidentId,
    assetId: input.assetId,
    authorizationId: input.authorization.id,
    incidentType: input.incidentType,
    priority: input.priority,
    steps: Object.freeze(steps),
    approvalsRequired: Object.freeze(approvalsRequired),
    executionEnabled: false,
    networkAccessed: false,
    targetModified: false,
    notice: "Plano orientativo. Nenhuma contenção, alteração, comunicação externa ou recuperação foi executada.",
  });
}
