export function normalizeStingerTaskTitle(request: string): string {
  return request.trim().replace(/\s+/g, " ").slice(0, 160) || "Execução STINGER";
}
