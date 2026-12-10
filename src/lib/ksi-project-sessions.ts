import type { KsiProjectSession } from "./ksi-persistence";
import { isValidKsiProjectKey } from "./ksi-project-key";

const MAX_ARCHIVED_PROJECTS = 5;
const MAX_ARCHIVED_MESSAGES = 8;
const MAX_ARCHIVED_MESSAGE_LENGTH = 1_000;

export function switchKsiProjectSession(
  sessions: Record<string, KsiProjectSession>,
  currentProject: string,
  nextProject: string,
  currentSession: KsiProjectSession,
): { sessions: Record<string, KsiProjectSession>; activeSession: KsiProjectSession | null } {
  if ((currentProject && !isValidKsiProjectKey(currentProject)) || !isValidKsiProjectKey(nextProject)) {\n    throw new Error("Identificador de projeto KSI inválido.");\n  }\n  if (!currentProject || currentProject === nextProject) {
    return { sessions, activeSession: sessions[nextProject] ?? null };
  }
  const activeSession = sessions[nextProject] ?? null;
  const remaining = Object.entries(sessions)
    .filter(([project]) => project !== currentProject && project !== nextProject);
  remaining.push([currentProject, {
    messages: currentSession.messages.slice(-MAX_ARCHIVED_MESSAGES).map(message => ({
      ...message,
      text: message.text.slice(0, MAX_ARCHIVED_MESSAGE_LENGTH),
    })),
    pendingRequest: currentSession.pendingRequest.slice(0, MAX_ARCHIVED_MESSAGE_LENGTH),
    attachments: currentSession.attachments.slice(0, 10).map(name => name.slice(0, 200)),
    pendingSetupRequest: (currentSession.pendingSetupRequest ?? "").slice(0, MAX_ARCHIVED_MESSAGE_LENGTH),
  }]);
  return {
    sessions: Object.fromEntries(remaining.slice(-MAX_ARCHIVED_PROJECTS)),
    activeSession,
  };
}
