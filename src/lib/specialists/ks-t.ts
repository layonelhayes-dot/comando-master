export type TechnologyCandidate = Readonly<{
  id: string; name: string; compatibility: number; licenseClarity: number; maintenance: number;
  security: number; platformFit: number; costMonthlyCents: number; evidence: readonly string[];
}>;
export type TechnologyEvaluation = Readonly<{
  id: string; name: string; score: number; monthlyCostCents: number;
  confidence: "high" | "medium" | "low"; criteria: Readonly<Record<string, number>>;
  screeningDecision: "shortlist" | "needs-review" | "reject" | "insufficient-data";
  decisionReasons: readonly string[]; errors: readonly string[]; valid: boolean;
}>;

const MAX_CANDIDATES = 500;
const MAX_EVIDENCE = 50;
const MAX_EVIDENCE_LENGTH = 512;
const MAX_ID_LENGTH = 128;
const MAX_NAME_LENGTH = 200;
const CRITERIA = ["compatibility", "licenseClarity", "maintenance", "security", "platformFit"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function evaluateTechnology(item: TechnologyCandidate): TechnologyEvaluation {
  const errors: string[] = [];
  if (!isRecord(item)) {
    return {
      id: "", name: "", score: 0, monthlyCostCents: 0, confidence: "low",
      criteria: { compatibility: 0, licenseClarity: 0, maintenance: 0, security: 0, platformFit: 0 },
      screeningDecision: "insufficient-data", decisionReasons: ["Candidate payload is not an object."],
      errors: ["Technology candidate must be an object."], valid: false,
    };
  }
  const id = typeof item.id === "string" ? item.id.trim() : "";
  const name = typeof item.name === "string" ? item.name.trim() : "";
  if (!id || id.length > MAX_ID_LENGTH) errors.push("Technology id is required and must be at most 128 characters.");
  if (!name || name.length > MAX_NAME_LENGTH) errors.push("Technology name is required and must be at most 200 characters.");

  const criteria: Record<string, number> = {};
  for (const key of CRITERIA) {
    const value = item[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 5) {
      errors.push(`${key} must be between 0 and 5.`);
      criteria[key] = 0;
    } else criteria[key] = value;
  }
  const cost = item.costMonthlyCents;
  if (!Number.isSafeInteger(cost) || (cost as number) < 0) errors.push("Monthly cost must be a non-negative safe integer in cents.");
  if (!Array.isArray(item.evidence) || item.evidence.length > MAX_EVIDENCE
    || !item.evidence.every((entry) => typeof entry === "string" && entry.trim().length > 0 && entry.length <= MAX_EVIDENCE_LENGTH)) {
    errors.push("Evidence must contain at most 50 non-empty text references of at most 512 characters.");
  }
  const valid = errors.length === 0;
  const score = valid ? Math.round((CRITERIA.reduce((total, key) => total + criteria[key]!, 0) / 25) * 100) : 0;
  const evidenceCount = Array.isArray(item.evidence) ? item.evidence.length : 0;
  // Plain text references are caller-supplied and have not been independently fetched or authenticated.
  // They can support triage, but must never produce high confidence or an automatic shortlist.
  const confidence: TechnologyEvaluation["confidence"] = !valid || evidenceCount === 0 ? "low" : "medium";
  const decisionReasons: string[] = [];
  let screeningDecision: TechnologyEvaluation["screeningDecision"];
  if (!valid) {
    screeningDecision = "insufficient-data";
    decisionReasons.push("Candidate data or evidence is incomplete or invalid.");
  } else if (criteria.security < 2) {
    screeningDecision = "reject";
    decisionReasons.push("Security score is below the minimum screening threshold.");
  } else if (criteria.licenseClarity < 2) {
    screeningDecision = "reject";
    decisionReasons.push("License clarity is below the minimum screening threshold.");
  } else if (confidence !== "high") {
    screeningDecision = "needs-review";
    decisionReasons.push("References were supplied by the caller and have not been independently verified; owner review is required.");
  } else if (score >= 80) {
    screeningDecision = "shortlist";
    decisionReasons.push("Provided scores and evidence meet the shortlist screening threshold.");
  } else {
    screeningDecision = "needs-review";
    decisionReasons.push("Overall score is below the shortlist threshold.");
  }
  return {
    id: id.slice(0, MAX_ID_LENGTH), name: name.slice(0, MAX_NAME_LENGTH), score,
    monthlyCostCents: valid ? cost as number : 0,
    confidence, criteria, screeningDecision, decisionReasons, errors, valid,
  };
}

export function rankTechnologyCandidates(items: readonly TechnologyCandidate[]) {
  if (!Array.isArray(items)) throw new Error("Technology candidates must be an array.");
  if (items.length > MAX_CANDIDATES) throw new Error(`Technology candidate batch exceeds ${MAX_CANDIDATES} entries.`);
  return items.map(evaluateTechnology).sort((a, b) =>
    Number(b.valid) - Number(a.valid) || b.score - a.score
    || a.monthlyCostCents - b.monthlyCostCents || a.id.localeCompare(b.id));
}

export function buildTechnologyReport(items: readonly TechnologyCandidate[]) {
  const candidates = rankTechnologyCandidates(items);
  return {
    generatedAt: null,
    candidateCount: candidates.length,
    validCandidateCount: candidates.filter((candidate) => candidate.valid).length,
    candidates,
    requiresOwnerApproval: true,
    evidenceTrust: "unverified-references-only" as const,
    notice: "Referências fornecidas não foram verificadas de forma independente; nenhuma avaliação autoriza instalação ou integração.",
  };
}
