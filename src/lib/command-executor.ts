import { supabase } from "@/integrations/supabase/client";

type Project = "comando-master" | "Controle" | "molde-master" | "pdv-loja-paqueta";

type RequestData = {
  project: Project;
  request: string;
  accessKey?: string;
};

async function invokeCommandCenter<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("command-center", { body });
  if (error) {
    const detail = data && typeof data === "object" && "error" in data
      ? String((data as {error: unknown}).error)
      : error.message;
    throw new Error(detail || "Não foi possível acessar a Edge Function do Supabase.");
  }
  if (data && typeof data === "object" && "error" in data) {
    throw new Error(String((data as {error: unknown}).error));
  }
  return data as T;
}

/** Conversa direta com o agente Gemini, sem executar alterações no repositório. */
export async function converseWithGemini({ data }: { data: { message: string; accessKey?: string } }): Promise<{reply: string}> {
  return invokeCommandCenter<{reply: string}>({ action: "chat", ...data });
}

/** Conversa com o agente ChatGPT por meio da Edge Function autenticada. */
export async function converseWithChatGPT({ data }: { data: { message: string; accessKey?: string } }): Promise<{reply: string}> {
  return invokeCommandCenter<{reply: string}>({ action: "chat-openai", ...data });
}

/** As operações sensíveis são executadas no Supabase, nunca dentro do APK. */
export async function analyzeProjectIdea({ data }: { data: RequestData }): Promise<{report: string}> {
  return invokeCommandCenter<{report: string}>({ action: "analyze", ...data });
}

export async function executeProjectChanges({ data }: { data: RequestData }): Promise<{
  success: boolean;
  summary: string;
  analysis: string;
  changedFiles: string[];
  commitSha: string;
  commitUrl: string;
  note: string;
}> {
  return invokeCommandCenter({ action: "execute", ...data });
}

export async function listDailyAuditAlerts(_legacyKey?: string): Promise<{alerts: Array<{
  number: number;
  title: string;
  body: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  state: "open" | "closed";
}>}> {
  return invokeCommandCenter({ action: "alerts" });
}
