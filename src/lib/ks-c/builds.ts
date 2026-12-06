/** KS-C build request contract shared by the KSI UI and build orchestration layer. */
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
    errors.push("Arquitetura de compilação KS-C desconhecida.");
  }
  if (request.variant && request.variant !== "debug" && request.variant !== "release") {
    errors.push("Variante de compilação inválida.");
  }
  return { valid: errors.length === 0, errors };
}


export type KsiProjectBuildPlatform = "android" | "ios" | "windows";
export type KsiProjectBuildVariant = "debug" | "release";

export interface KsiProjectBuildRequest {
  sourceRepository: string;
  sourceCommitSha: string;
  sourcePath?: string;
  platform: KsiProjectBuildPlatform;
  variant?: KsiProjectBuildVariant;
  appName: string;
  applicationId: string;
}

export interface KsiProjectBuildValidation {
  valid: boolean;
  errors: string[];
  normalized?: KsiProjectBuildRequest;
}

/** Validates immutable GitHub build input before KS-C dispatches a platform job. */
export function validateKsiProjectBuildRequest(value: unknown): KsiProjectBuildValidation {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { valid: false, errors: ["Solicitação de empacotamento inválida."] };
  }

  const input = value as Record<string, unknown>;
  const errors: string[] = [];
  const sourceRepository = typeof input.sourceRepository === "string" ? input.sourceRepository.trim() : "";
  const sourceCommitSha = typeof input.sourceCommitSha === "string" ? input.sourceCommitSha.trim() : "";
  const sourcePath = typeof input.sourcePath === "string" && input.sourcePath.trim() ? input.sourcePath.trim() : ".";
  const appName = typeof input.appName === "string" ? input.appName.trim() : "";
  const applicationId = typeof input.applicationId === "string" ? input.applicationId.trim() : "";
  const platform = input.platform;
  const variant = input.variant ?? "debug";

  if (!/^[A-Za-z0-9_.-]{1,100}\\/[A-Za-z0-9_.-]{1,100}$/.test(sourceRepository) ||
      sourceRepository.split("/").some(segment => segment === "." || segment === "..")) {
    errors.push("Informe o repositório de origem no formato proprietário/nome.");
  }
  if (!/^[a-f0-9]{40}$/i.test(sourceCommitSha)) {
    errors.push("Informe o commit SHA completo de 40 caracteres; branches e tags mutáveis não são aceitas.");
  }
  if (sourcePath !== "." && (
    sourcePath.length > 200 || sourcePath.startsWith("/") || sourcePath.includes("\\\\") ||
    sourcePath.split("/").some(segment => !segment || segment === "." || segment === "..")
  )) {
    errors.push("O caminho do projeto deve ser relativo e não pode conter segmentos de travessia.");
  }
  if (platform !== "android" && platform !== "ios" && platform !== "windows") {
    errors.push("Plataforma KS-C não suportada.");
  }
  if (variant !== "debug" && variant !== "release") {
    errors.push("Variante de build inválida.");
  }
  if (!appName || appName.length > 50) {
    errors.push("O nome do aplicativo deve ter entre 1 e 50 caracteres.");
  }
  if (!APPLICATION_ID.test(applicationId)) {
    errors.push("O identificador do aplicativo deve usar o formato reverso de domínio.");
  }

  if (errors.length) return { valid: false, errors };
  return {
    valid: true,
    errors: [],
    normalized: {
      sourceRepository,
      sourceCommitSha: sourceCommitSha.toLowerCase(),
      sourcePath,
      platform: platform as KsiProjectBuildPlatform,
      variant: variant as KsiProjectBuildVariant,
      appName,
      applicationId,
    },
  };
}
