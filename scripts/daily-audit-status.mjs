export function classifyAuditCoverage({ scannedFiles, totalBatches, completedBatches }) {
  if (!Number.isSafeInteger(scannedFiles) || scannedFiles <= 0) {
    return { status: "incomplete", reason: "no_files_scanned" };
  }
  if (!Number.isSafeInteger(totalBatches) || totalBatches <= 0) {
    return { status: "incomplete", reason: "no_batches" };
  }
  if (!Number.isSafeInteger(completedBatches) || completedBatches !== totalBatches) {
    return { status: "incomplete", reason: "batches_incomplete" };
  }
  return { status: "completed", reason: null };
}

export function buildAuditFailureResult(repository, error) {
  return {
    repository,
    branch: "unknown",
    status: "failed",
    scannedFiles: 0,
    totalBatches: 0,
    completedBatches: 0,
    findings: [],
    error: error instanceof Error ? error.message : String(error),
  };
}

export function getConfiguredAuditProviders({ openai, gemini, nemotron }) {
  return [
    openai ? "openai" : null,
    gemini ? "gemini" : null,
    nemotron ? "nemotron" : null,
  ].filter(Boolean);
}
