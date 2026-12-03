import { getKsiCRuntimeInfo } from "./runtime";
import { isKsiHostAvailable } from "./native-bridge";
import { getKsiNetworkStatus } from "../ksi-core/native";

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
