import { getKsiCRuntimeInfo } from "./runtime";
import { isKsiHostAvailable } from "./native-bridge";
import { getKsiNetworkStatus } from "../ksi-core/native";
import { getKsiCModuleDefinitions } from "./modules";

export interface KsiDiagnosticCheck {
  id: string;
  label: string;
  status: "passed" | "warning" | "failed" | "not-run";
  detail: string;
}

export interface KsiDiagnosticReport {
  product: "KSI — Kinetic Solutions Interface";
  tool: "KSIC";
  generatedAt: string;
  runtime: ReturnType<typeof getKsiCRuntimeInfo>;
  checks: KsiDiagnosticCheck[];
}

/** Read-only diagnostics; hardware prompts and destructive tests are deliberately excluded. */
export async function runKsiDiagnostics(): Promise<KsiDiagnosticReport> {
  const runtime = getKsiCRuntimeInfo();
  const checks: KsiDiagnosticCheck[] = [
    {
      id: "runtime",
      label: "KSIC Runtime",
      status: runtime?.state === "ready" ? "passed" : runtime?.state === "degraded" ? "warning" : "failed",
      detail: runtime ? `Estado: ${runtime.state}; versão: ${runtime.version}` : "Runtime ainda não inicializado.",
    },
    {
      id: "host-bridge",
      label: "Ponte nativa KSI",
      status: isKsiHostAvailable() ? "passed" : "warning",
      detail: isKsiHostAvailable() ? "Host KSI disponível." : "Host próprio indisponível; pode estar em ambiente web ou usando compatibilidade.",
    },
  ];

  try {
    const definitions = getKsiCModuleDefinitions();
    const moduleStates = runtime?.modules ?? [];
    const degraded = moduleStates.filter(module => module.state === "degraded");
    checks.push({
      id: "module-registry",
      label: "Registro e dependências dos módulos",
      status: degraded.length ? "warning" : "passed",
      detail: degraded.length
        ? `${definitions.length} módulos registrados; ${degraded.length} degradado(s): ${degraded.map(module => module.id).join(", ")}.`
        : `${definitions.length} módulos registrados; dependências sem ciclos ou referências ausentes.`,
    });
  } catch (error) {
    checks.push({
      id: "module-registry",
      label: "Registro e dependências dos módulos",
      status: "failed",
      detail: error instanceof Error ? error.message : "Falha ao validar o registro de módulos.",
    });
  }

  try {
    const network = await getKsiNetworkStatus();
    checks.push({
      id: "network",
      label: "Conectividade",
      status: network.connected ? "passed" : "warning",
      detail: network.connected ? `Conectado (${network.connectionType}).` : "Sem conexão; recursos offline continuam disponíveis conforme suporte local.",
    });
  } catch (error) {
    checks.push({
      id: "network",
      label: "Conectividade",
      status: "failed",
      detail: error instanceof Error ? error.message : "Falha ao consultar a rede.",
    });
  }

  return {
    product: "KSI — Kinetic Solutions Interface",
    tool: "KSIC",
    generatedAt: new Date().toISOString(),
    runtime,
    checks,
  };
}
