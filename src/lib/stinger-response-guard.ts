/** Validates the authenticated Command Center response before STINGER marks an operation complete. */
export function getCommandCenterFailure(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "O Command Center retornou uma resposta inválida.";
  }
  const response = value as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(response, "error")) {
    return typeof response.error === "string" && response.error.trim()
      ? response.error
      : "O Command Center retornou um campo de erro inválido.";
  }
  if (Object.prototype.hasOwnProperty.call(response, "success") && typeof response.success !== "boolean") {
    return "O Command Center retornou um status de sucesso inválido.";
  }
  if (response.success === false) {
    return typeof response.message === "string" && response.message.trim()
      ? response.message
      : "O Command Center informou que a operação não foi concluída.";
  }
  if (Object.keys(response).length === 0) {
    return "O Command Center retornou uma resposta vazia.";
  }
  return null;
}
