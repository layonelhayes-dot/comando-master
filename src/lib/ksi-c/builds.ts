/** KSIC build request contract shared by the KSI UI and build orchestration layer. */
export type KsiBuildTarget = "hybrid" | "native-android";
export type KsiBuildVariant = "debug" | "release";

export interface KsiBuildRequest {
  appName: string;
  applicationId: string;
  target: KsiBuildTarget;
  variant?: KsiBuildVariant;
  sourceRevision?: string;
}

export interface KsiBuildValidation {
  valid: boolean;
  errors: string[];
}

const APPLICATION_ID = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;

export function validateKsiBuildRequest(request: KsiBuildRequest): KsiBuildValidation {
  const errors: string[] = [];
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    return { valid: false, errors: ["Solicitação de compilação inválida."] };
  }
  if (typeof request.appName !== "string" || !request.appName.trim() || request.appName.length > 50) {
    errors.push("O nome do aplicativo deve ter entre 1 e 50 caracteres.");
  }
  if (typeof request.applicationId !== "string" || !APPLICATION_ID.test(request.applicationId)) {
    errors.push("O identificador Android deve usar o formato reverso de domínio, por exemplo com.exemplo.app.");
  }
  if (request.target !== "hybrid" && request.target !== "native-android") {
    errors.push("Arquitetura de compilação KSIC desconhecida.");
  }
  if (request.variant && request.variant !== "debug" && request.variant !== "release") {
    errors.push("Variante de compilação inválida.");
  }
  return { valid: errors.length === 0, errors };
}
