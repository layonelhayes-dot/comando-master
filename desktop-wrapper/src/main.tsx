import React, { type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { KsiApp } from "../../src/routes/index";
import { KsiAuthGate } from "../../src/components/KsiAuthGate";
import "../../src/styles.css";

class StartupBoundary extends React.Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[KSI Windows] Interface startup failed.", error, info.componentStack);
  }
  render() {
    if (this.state.error) return <main style={{ minHeight: "100vh", background: "#050a07", color: "#fff", padding: 24 }}>
      <h1 style={{ color: "#00ff66" }}>KSI — falha na inicialização</h1>
      <pre style={{ whiteSpace: "pre-wrap" }}>{this.state.error.message}</pre>
    </main>;
    return this.props.children;
  }
}

const root = document.getElementById("root");
if (!root) throw new Error("KSI root element was not found.");
createRoot(root).render(<React.StrictMode><StartupBoundary><KsiAuthGate><KsiApp /></KsiAuthGate></StartupBoundary></React.StrictMode>);