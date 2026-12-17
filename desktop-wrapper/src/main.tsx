import React, { type ErrorInfo, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { createRoot } from "react-dom/client";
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

type HostEvent = { data: unknown };
type HostListener = (event: HostEvent) => void;
type HostRequest = { id: string; method: string; args: Record<string, unknown> };
type HostResponse = { id: string; ok: boolean; result?: unknown; error?: string };

const hostListeners = new Set<HostListener>();
const notificationTimers = new Map<number, number>();

function publishHostResponse(response: HostResponse) {
  const event = { data: JSON.stringify(response) };
  hostListeners.forEach(listener => listener(event));
}

async function requestDesktopCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("A câmera não está disponível neste Windows.");
  const stream = await navigator.mediaDevices.getUserMedia({ video: true });
  stream.getTracks().forEach(track => track.stop());
  return { camera: "granted" };
}

async function captureDesktopCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("A câmera não está disponível neste Windows.");
  const stream = await navigator.mediaDevices.getUserMedia({ video: true });
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight;
    if (!sourceWidth || !sourceHeight) throw new Error("A câmera não forneceu um quadro válido.");
    const scale = Math.min(1, 1280 / Math.max(sourceWidth, sourceHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível processar a imagem da câmera.");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL("image/jpeg", 0.82).split(",")[1];
    if (!encoded) throw new Error("A câmera não retornou uma imagem válida.");
    return { data: encoded, format: "jpeg" as const };
  } finally {
    stream.getTracks().forEach(track => track.stop());
  }
}

async function scheduleDesktopNotification(args: Record<string, unknown>) {
  if (typeof Notification === "undefined") throw new Error("Notificações não são suportadas neste Windows.");
  const id = Number(args.id);
  const title = typeof args.title === "string" ? args.title.slice(0, 100) : "";
  const body = typeof args.body === "string" ? args.body.slice(0, 500) : "";
  const at = Number(args.at);
  if (!Number.isSafeInteger(id) || !title.trim() || !body.trim() || !Number.isFinite(at)) {
    throw new Error("Agendamento de notificação inválido.");
  }
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Permissão de notificações não concedida.");
  const previous = notificationTimers.get(id);
  if (previous !== undefined) window.clearTimeout(previous);
  const fire = () => {
    const remaining = at - Date.now();
    if (remaining > 0) {
      notificationTimers.set(id, window.setTimeout(fire, Math.min(remaining, 2_147_000_000)));
      return;
    }
    notificationTimers.delete(id);
    new Notification(title, { body });
  };
  fire();
  return { id };
}

async function dispatchDesktopHostRequest(request: HostRequest): Promise<unknown> {
  switch (request.method) {
    case "network.status": {
      const connected = navigator.onLine;
      return { connected, connectionType: connected ? "unknown" : "none" };
    }
    case "camera.permission":
      try { return await requestDesktopCamera(); }
      catch { return { camera: "denied" }; }
    case "camera.capture":
      return captureDesktopCamera();
    case "notification.schedule":
      return scheduleDesktopNotification(request.args);
    default:
      return invoke("ksi_host_command", { method: request.method, args: request.args });
  }
}

// Adapt the existing KSI host contract to Tauri v2. The React application
// therefore reuses the same allowlisted bridge as the Android host.
(window as Window & { KSIHost?: {
  platform?: string;
  postMessage: (message: string) => void;
  addEventListener: (type: "message", listener: HostListener) => void;
  removeEventListener: (type: "message", listener: HostListener) => void;
} }).KSIHost = {
  platform: "windows-tauri",
  postMessage(message: string) {
    let request: HostRequest;
    try {
      request = JSON.parse(message) as HostRequest;
      if (!request || typeof request.id !== "string" || typeof request.method !== "string" ||
          !request.args || typeof request.args !== "object" || Array.isArray(request.args)) return;
    } catch {
      return;
    }
    void dispatchDesktopHostRequest(request).then(
      result => publishHostResponse({ id: request.id, ok: true, result }),
      error => publishHostResponse({
        id: request.id,
        ok: false,
        error: error instanceof Error ? error.message.slice(0, 300) : "KSI Windows native request failed.",
      }),
    );
  },
  addEventListener(type, listener) {
    if (type === "message") hostListeners.add(listener);
  },
  removeEventListener(type, listener) {
    if (type === "message") hostListeners.delete(listener);
  },
};

const root = document.getElementById("root");
if (!root) throw new Error("KSI root element was not found.");
const reactRoot = createRoot(root);
reactRoot.render(
  <main style={{ minHeight: "100vh", background: "#050a07", color: "#9dffbb", display: "grid", placeContent: "center", textAlign: "center" }}>
    <h1 style={{ color: "#00ff66", letterSpacing: "0.18em" }}>KSI</h1>
    <p>Inicializando o ambiente nativo...</p>
  </main>,
);

// Load the KSI application only after the Tauri host is installed. KS-C
// capability registration runs during module initialization and must detect
// the native host before it computes the platform capability set.
void Promise.all([
  import("../../src/routes/index"),
  import("../../src/components/KsiAuthGate"),
]).then(([{ KsiApp }, { KsiAuthGate }]) => {
  reactRoot.render(
    <React.StrictMode>
      <StartupBoundary>
        <KsiAuthGate><KsiApp /></KsiAuthGate>
      </StartupBoundary>
    </React.StrictMode>,
  );
}).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Falha ao carregar os módulos KSI.";
  reactRoot.render(
    <main style={{ minHeight: "100vh", background: "#050a07", color: "#fff", padding: 24 }}>
      <h1 style={{ color: "#00ff66" }}>KSI — falha na inicialização</h1>
      <pre style={{ whiteSpace: "pre-wrap" }}>{message}</pre>
    </main>,
  );
});