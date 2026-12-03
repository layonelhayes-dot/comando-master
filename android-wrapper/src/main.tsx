import React, { type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { KsiApp } from "../../src/routes/index";
import { KsiAuthGate } from "../../src/components/KsiAuthGate";
import { bootKsiCRuntime } from "../../src/lib/ksi-c";
import "../../src/styles.css";

class StartupErrorBoundary extends React.Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[KSI startup] Falha ao renderizar a interface.", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <main style={{ minHeight: "100vh", background: "#050a07", color: "#fff", padding: 24, fontFamily: "system-ui, sans-serif" }}>
          <h1 style={{ color: "#00ff66" }}>KSI — falha na inicialização</h1>
          <p>O aplicativo encontrou um erro ao abrir. Envie esta mensagem ao suporte:</p>
          <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: "#101a13", padding: 16, borderRadius: 8 }}>{this.state.error.message || String(this.state.error)}</pre>
        </main>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("KSI root element was not found.");

// Initialize the platform-owned KSIC runtime boundary before the UI starts.
void bootKsiCRuntime()
  .then((info) => console.info("[KSIC] Runtime pronto.", info))
  .catch((error) => console.error("[KSIC] Runtime iniciou em modo degradado.", error));

window.addEventListener("error", (event) => {
  console.error("[KSI startup] Erro global.", event.error || event.message);
});
window.addEventListener("unhandledrejection", (event) => {
  console.error("[KSI startup] Promise rejeitada.", event.reason);
});

createRoot(rootElement).render(
  <React.StrictMode>
    <StartupErrorBoundary>
      <KsiAuthGate>
        <KsiApp />
      </KsiAuthGate>
    </StartupErrorBoundary>
  </React.StrictMode>,
);
