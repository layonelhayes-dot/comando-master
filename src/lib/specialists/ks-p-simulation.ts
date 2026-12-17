import {
  comparePhantomDetections,
  validatePhantomAuthorization,
  type PhantomAuthorization,
  type PhantomDetectionMetrics,
} from "./ks-p";

export type PhantomSyntheticScenarioId =
  | "suspicious-authentication"
  | "api-rate-anomaly"
  | "integrity-drift"
  | "synthetic-data-access";

type ScenarioDefinition = Readonly<{
  id: PhantomSyntheticScenarioId;
  title: string;
  description: string;
  signalId: string;
  detectionId: string;
  eventType: string;
  severity: "low" | "medium" | "high";
}>;

const SCENARIOS: readonly ScenarioDefinition[] = Object.freeze([
  {
    id: "suspicious-authentication",
    title: "Autenticação suspeita",
    description: "Evento fictício de várias falhas de autenticação seguidas de um acesso sintético.",
    signalId: "signal-auth-anomaly",
    detectionId: "detect-auth-anomaly",
    eventType: "synthetic.authentication.anomaly",
    severity: "medium",
  },
  {
    id: "api-rate-anomaly",
    title: "Anomalia de frequência de API",
    description: "Sequência fictícia de requisições acima do limite de referência; nenhuma requisição é enviada.",
    signalId: "signal-api-rate",
    detectionId: "detect-api-rate",
    eventType: "synthetic.api.rate-anomaly",
    severity: "high",
  },
  {
    id: "integrity-drift",
    title: "Alteração de integridade",
    description: "Registro fictício de alteração inesperada em um arquivo de laboratório; nenhum arquivo é modificado.",
    signalId: "signal-integrity-drift",
    detectionId: "detect-integrity-drift",
    eventType: "synthetic.file.integrity-drift",
    severity: "high",
  },
  {
    id: "synthetic-data-access",
    title: "Acesso anômalo a dados sintéticos",
    description: "Evento fictício de leitura fora do padrão sobre dados inexistentes e sintéticos.",
    signalId: "signal-data-access",
    detectionId: "detect-data-access",
    eventType: "synthetic.data.access-anomaly",
    severity: "medium",
  },
]);

export type PhantomSyntheticSimulationResult = Readonly<{
  scenarioId: PhantomSyntheticScenarioId;
  title: string;
  assetId: string;
  authorizationId: string;
  status: "detected" | "missed";
  expectedSignalIds: readonly string[];
  detectedSignalIds: readonly string[];
  falsePositiveSignalIds: readonly string[];
  detectionId: string;
  event: Readonly<{
    eventId: string;
    eventType: string;
    severity: "low" | "medium" | "high";
    synthetic: true;
  }>;
  metrics: PhantomDetectionMetrics;
  safety: Readonly<{
    simulationOnly: true;
    networkAccessed: false;
    targetModified: false;
    responseExecuted: false;
    dataAccessed: false;
    persistence: "none";
  }>;
  notice: string;
}>;

/**
 * Runs a deterministic defensive tabletop simulation using synthetic event data.
 * It does not generate traffic, access data, modify a target, or execute a response.
 */
export function runPhantomSyntheticScenario(input: {
  authorization: PhantomAuthorization;
  assetId: string;
  scenarioId: PhantomSyntheticScenarioId;
  enabledDetections: readonly string[];
  additionalDetectedSignalIds?: readonly string[];
  now?: number;
}): PhantomSyntheticSimulationResult {
  if (!input || typeof input !== "object") throw new Error("A simulation input is required.");
  const authorization = validatePhantomAuthorization(input.authorization, input.now);
  if (!authorization.valid || !authorization.active) {
    throw new Error("An active, structurally valid authorization is required.");
  }
  if (input.authorization.targetKind !== "generated-lab") {
    throw new Error("Synthetic scenarios are restricted to generated-lab authorizations.");
  }
  if (!input.authorization.allowedTechniques.includes("detection-validation")) {
    throw new Error("Detection validation is not explicitly authorized.");
  }
  if (!input.authorization.targetAssetIds.includes(input.assetId)
    || input.authorization.excludedAssetIds.includes(input.assetId)) {
    throw new Error("Simulation asset is outside the exact authorized scope.");
  }
  if (!Array.isArray(input.enabledDetections) || input.enabledDetections.length > 100
    || !input.enabledDetections.every((id) => typeof id === "string" && /^[a-z0-9][a-z0-9-]{2,63}$/.test(id))
    || new Set(input.enabledDetections).size !== input.enabledDetections.length) {
    throw new Error("Enabled detection identifiers must be unique, safe, and bounded.");
  }
  const extraSignals = input.additionalDetectedSignalIds ?? [];
  if (!Array.isArray(extraSignals) || extraSignals.length > 50
    || !extraSignals.every((id) => typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/.test(id))
    || new Set(extraSignals).size !== extraSignals.length) {
    throw new Error("Additional synthetic detection signals must be unique, safe, and bounded.");
  }
  const scenario = SCENARIOS.find((item) => item.id === input.scenarioId);
  if (!scenario) throw new Error("Unsupported synthetic scenario.");
  const detected = input.enabledDetections.includes(scenario.detectionId);
  const expectedSignalIds = Object.freeze([scenario.signalId]);
  if (extraSignals.includes(scenario.signalId)) throw new Error("An expected signal cannot also be supplied as an additional false-positive signal.");
  const detectedSignalIds = Object.freeze([...(detected ? [scenario.signalId] : []), ...extraSignals]);
  const metrics = comparePhantomDetections({ expectedSignalIds, detectedSignalIds });
  return Object.freeze({
    scenarioId: scenario.id,
    title: scenario.title,
    assetId: input.assetId,
    authorizationId: input.authorization.id,
    status: detected ? "detected" : "missed",
    expectedSignalIds,
    detectedSignalIds,
    falsePositiveSignalIds: Object.freeze([...extraSignals]),
    detectionId: scenario.detectionId,
    event: Object.freeze({
      eventId: `synthetic-${scenario.id}`,
      eventType: scenario.eventType,
      severity: scenario.severity,
      synthetic: true as const,
    }),
    metrics,
    safety: Object.freeze({
      simulationOnly: true as const,
      networkAccessed: false as const,
      targetModified: false as const,
      responseExecuted: false as const,
      dataAccessed: false as const,
      persistence: "none" as const,
    }),
    notice: "Resultado de simulação determinística com telemetria fictícia. Não comprova detecção em produção nem substitui um Cyber Range isolado.",
  });
}

export function listPhantomSyntheticScenarios(): readonly Readonly<{
  id: PhantomSyntheticScenarioId;
  title: string;
  description: string;
  detectionId: string;
  severity: "low" | "medium" | "high";
}>[] {
  return Object.freeze(SCENARIOS.map(({ id, title, description, detectionId, severity }) =>
    Object.freeze({ id, title, description, detectionId, severity })));
}
