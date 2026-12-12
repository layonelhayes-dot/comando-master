export const MODES = ["Conversar", "Analisar", "Criar", "Planejar"] as const;
export type Mode = (typeof MODES)[number];

export type Message = {
  role: "user" | "assistant";
  text: string;
  agent?: string;
  /** Presentation only: marks a failure reported by an existing flow. */
  tone?: "error";
};

export type AuditAlert = {
  number: number;
  title: string;
  body: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  state: "open" | "closed";
};

export type SystemStatus = {
  tone: "idle" | "busy" | "warn" | "error";
  label: string;
};

/** "command" is the Command Center; any other value is a module id from modules.ts. */
export type View = "command" | string;
