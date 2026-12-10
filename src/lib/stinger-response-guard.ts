/** Validates the envelope returned by the authenticated Command Center before an operation is marked complete. */
export function getCommandCenterFailure(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "O Command Center retornou uma resposta inválida.";
  }
  const response = value as Record<string, unknown>;
  if (typeof response.error === "string" && response.error.trim()) return response.error;
  if (response.success === false) {
    return typeof response.message === "string" && response.message.trim()
      ? response.message
      : "O Command Center informou que a operação não foi concluída.";
  }
  return null;
}
