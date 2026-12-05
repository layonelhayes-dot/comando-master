export type CommandRateLimit = { maxAttempts:number; windowSeconds:number };

const LIMITS: Record<string, CommandRateLimit> = {
  chat: { maxAttempts:20, windowSeconds:300 },
  "chat-openai": { maxAttempts:20, windowSeconds:300 },
  analyze: { maxAttempts:5, windowSeconds:600 },
  execute: { maxAttempts:2, windowSeconds:600 },
  "repair-pr": { maxAttempts:2, windowSeconds:600 },
  "ksic-generate-spec": { maxAttempts:5, windowSeconds:600 },
  "github-dispatch": { maxAttempts:5, windowSeconds:600 },
  "integration-save": { maxAttempts:8, windowSeconds:600 },
};

export function getCommandRateLimit(action: unknown): CommandRateLimit {
  if (typeof action !== "string" || !/^[a-z][a-z0-9-]{0,63}$/.test(action)) {
    return { maxAttempts:10, windowSeconds:300 };
  }
  return LIMITS[action] ?? { maxAttempts:30, windowSeconds:300 };
}
