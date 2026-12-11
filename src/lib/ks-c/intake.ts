import { validateKsiBuildRequest, type KsiBuildRequest, type KsiBuildTarget } from "./builds";

export type KsiSourceStack = "capacitor" | "web" | "tauri" | "native-spec" | "unsupported";

export interface KsiSourceProjectRequest extends KsiBuildRequest {
  repository: string;
  /** Required immutable commit SHA; branch names and tags are not accepted here. */
  sourceRevision: string;
}

export interface KsiSourceProjectPlan {
  repository: string;
  sourceRevision: string;
  target: KsiBuildTarget;
  variant: "debug" | "release";
  stack: KsiSourceStack;
  stages: readonly string[];
}

export interface KsiSourceProjectValidation {
  valid: boolean;
  errors: string[];
  stack: KsiSourceStack;
  plan: KsiSourceProjectPlan | null;
}

const REPOSITORY = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const SHA40 = /^[0-9a-f]{40}$/i;

export function detectKsiSourceStack(paths: readonly string[]): KsiSourceStack {
  const files = new Set(paths);
  if (files.has("src-tauri/tauri.conf.json") && files.has("src-tauri/Cargo.toml")) return "tauri";
  if (files.has("ks-c/app.json") || files.has("app-spec.json")) return "native-spec";
  if (files.has("package.json") && (
      files.has("capacitor.config.ts") || files.has("capacitor.config.json") ||
      files.has("capacitor.config.js") || files.has("capacitor.config.mjs")
  )) return "capacitor";
  if (files.has("package.json") &&
      (paths.some(path => /^vite\.config\.[^/]+$/.test(path)) ||
       paths.some(path => /^next\.config\.[^/]+$/.test(path)) ||
       files.has("index.html"))) return "web";
  return "unsupported";
}

function targetSupportsStack(target: KsiBuildTarget, stack: KsiSourceStack): boolean {
  if (stack === "unsupported") return false;
  if (target === "windows") return stack === "tauri" || stack === "web" || stack === "capacitor";
  if (target === "native-android") return stack === "native-spec" || stack === "capacitor" || stack === "web";
  if (target === "ios") return stack === "capacitor" || stack === "web";
  return stack === "capacitor" || stack === "web";
}

/**
 * Validates a source project and returns a deterministic build plan.
 * This is intake planning only; it does not fetch repositories or run builds.
 */
export function createKsiSourceProjectPlan(
  request: KsiSourceProjectRequest,
  sourcePaths: readonly string[],
): KsiSourceProjectValidation {
  const errors: string[] = [];
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    return { valid: false, errors: ["Solicitação de projeto KS-C inválida."], stack: "unsupported", plan: null };
  }

  if (typeof request.repository !== "string" || !REPOSITORY.test(request.repository) ||
      request.repository.split("/").some(part => part === "." || part === "..")) {
    errors.push("O repositório de origem deve usar o formato proprietário/nome.");
  }
  if (typeof request.sourceRevision !== "string" || !SHA40.test(request.sourceRevision)) {
    errors.push("O KS-C exige um commit SHA completo de 40 caracteres; branches e tags não são aceitas como revisão final.");
  }
  if (!Array.isArray(sourcePaths) || sourcePaths.length === 0 ||
      sourcePaths.some(path => typeof path !== "string" || !path || path.startsWith("/") || path.includes("\\") ||
        path.split("/").some(segment => !segment || segment === "." || segment === ".."))) {
    errors.push("A lista de caminhos da origem é inválida ou vazia.");
  }

  const baseValidation = validateKsiBuildRequest(request);
  errors.push(...baseValidation.errors);
  const stack = Array.isArray(sourcePaths) ? detectKsiSourceStack(sourcePaths) : "unsupported";
  if (stack === "unsupported") errors.push("O KS-C não reconheceu uma estrutura de projeto compatível.");
  else if (!targetSupportsStack(request.target, stack)) {
    errors.push("A estrutura detectada não é compatível com a plataforma solicitada.");
  }

  if (errors.length) return { valid: false, errors: [...new Set(errors)], stack, plan: null };

  const stages = [
    "resolve-and-verify-immutable-sha",
    "checkout-isolated-source",
    "validate-project-manifest",
    "scan-source-and-dependencies",
    "install-pinned-dependencies",
  ];
  if (stack === "native-spec") {
    stages.push("validate-native-app-spec", "compile-android-template", "verify-installable-apk", "verify-artifact-and-source-provenance");
  } else {
    stages.push("detect-and-build-web-application");
    if (request.target === "hybrid") {
      stages.push(
        "prepare-capacitor-android", "compile-android-artifacts",
        "prepare-capacitor-ios", "compile-ios-archive",
      );
    } else if (request.target === "native-android") {
      stages.push("prepare-capacitor-android", "compile-android-artifacts");
    } else if (request.target === "ios") {
      stages.push("prepare-capacitor-ios", "compile-ios-archive");
    } else {
      stages.push("prepare-tauri-windows", "compile-windows-installer");
    }
    stages.push("verify-artifact-and-source-provenance");
  }
  stages.push("publish-build-result-to-stinger");

  return {
    valid: true,
    errors: [],
    stack,
    plan: {
      repository: request.repository,
      sourceRevision: request.sourceRevision.toLowerCase(),
      target: request.target,
      variant: request.variant ?? "debug",
      stack,
      stages,
    },
  };
}
