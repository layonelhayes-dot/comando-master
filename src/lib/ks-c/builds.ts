/** KS-C build request contract shared by the KSI UI and build orchestration layer. */
export type KsiBuildTarget = "hybrid" | "native-android" | "ios" | "windows";
export type KsiBuildVariant = "debug" | "release";

export interface KsiBuildRequest {
  appName: string;
  /** Reverse-DNS package/bundle identity; Windows uses it as the stable app identity. */
  applicationId: string;
  target: KsiBuildTarget;
  variant?: KsiBuildVariant;
  /** Immutable Git commit SHA resolved before any platform build starts. */
  sourceRevision?: string;
}

export interface KsiBuildValidation {
  valid: boolean;
  errors: string[];
}

const APPLICATION_ID = /^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
const TARGETS = new Set<KsiBuildTarget>(["hybrid", "native-android", "ios", "windows"]);

/** Validates platform-neutral metadata before dispatching to a platform-specific runner. */
export function validateKsiBuildRequest(request: KsiBuildRequest): KsiBuildValidation {
  const errors: string[] = [];
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    return { valid: false, errors: ["Solicitação de compilação inválida."] };
  }
  if (typeof request.appName !== "string" || !request.appName.trim() || request.appName.length > 50) {
    errors.push("O nome do aplicativo deve ter entre 1 e 50 caracteres.");
  }
  if (typeof request.applicationId !== "string" || !APPLICATION_ID.test(request.applicationId)) {
    errors.push("O identificador do aplicativo deve usar o formato reverso de domínio, por exemplo com.exemplo.app.");
  }
  if (typeof request.target !== "string" || !TARGETS.has(request.target)) {
    errors.push("Plataforma de compilação KS-C desconhecida.");
  }
  if (request.variant && request.variant !== "debug" && request.variant !== "release") {
    errors.push("Variante de compilação inválida.");
  }
  if (request.sourceRevision != null && !/^[0-9a-f]{40}$/i.test(request.sourceRevision)) {
    errors.push("A revisão de origem deve ser um commit SHA completo de 40 caracteres.");
  }
  return { valid: errors.length === 0, errors };
}
