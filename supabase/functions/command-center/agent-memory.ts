import type { AgentMemory, IntelligenceAgentId } from "./native-intelligence.ts";

type MemoryRow = { memory: string };
type QueryResult = { data: MemoryRow[] | null; error: { message?: string } | null };
type SelectQuery = {
  eq(column: string, value: string): SelectQuery;
  order(column: string, options: { ascending: boolean }): SelectQuery;
  limit(count: number): PromiseLike<QueryResult>;
};
export type AgentMemorySupabaseClient = {
  from(table: string): { select(columns: string): SelectQuery };
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message?: string } | null }>;
};

const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const PROJECT_PATTERN = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const MEMORY_SECRET_PATTERN = /(?:api[_-]?key|secret|password|authorization|access[_-]?token|refresh[_-]?token|credential)\s*[:=]\s*\S+|\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{12,})\b|-----BEGIN [A-Z ]*PRIVATE KEY-----|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/i;

function validateScope(agentId: IntelligenceAgentId, userId: string, project: string): void {
  if (agentId !== "ksi-programmer" && agentId !== "ksi-test-engineer") {
    throw new Error("Agente sem namespace de memória autorizado.");
  }
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
    throw new Error("O identificador do usuário precisa ser um UUID válido.");
  }
  if (typeof project !== "string" || !PROJECT_PATTERN.test(project) ||
      project.split("/").some(segment => segment === "." || segment === "..")) {
    throw new Error("Projeto inválido para memória KSI.");
  }
}

export function createSupabaseAgentMemory(client: AgentMemorySupabaseClient): AgentMemory {
  if (!client || typeof client.from !== "function" || typeof client.rpc !== "function") {
    throw new Error("Cliente de persistência da memória KSI inválido.");
  }

  return Object.freeze({
    async load(agentId: IntelligenceAgentId, userId: string, project: string): Promise<readonly string[]> {
      validateScope(agentId, userId, project);
      const { data, error } = await client
        .from("ksi_agent_memories")
        .select("memory")
        .eq("agent_id", agentId)
        .eq("user_id", userId)
        .eq("project", project)
        .order("created_at", { ascending: false })
        .limit(8);
      if (error) throw new Error("Não foi possível carregar a memória persistente do agente KSI.");
      return Object.freeze((data ?? [])
        .filter((row): row is MemoryRow =>
          Boolean(row) && typeof row.memory === "string" && !MEMORY_SECRET_PATTERN.test(row.memory))
        .map(row => row.memory.slice(0, 2_000)));
    },

    async save(agentId: IntelligenceAgentId, userId: string, project: string, memory: string): Promise<void> {
      validateScope(agentId, userId, project);
      if (typeof memory !== "string" || !memory.trim() || memory.length > 2_000 ||
          Array.from(memory).some(character => {
            const code = character.charCodeAt(0);
            return code <= 8 || (code >= 11 && code <= 12) ||
              (code >= 14 && code <= 31) || code === 127;
          }) ||
          MEMORY_SECRET_PATTERN.test(memory)) {
        throw new Error("A memória foi rejeitada por estar vazia, extensa, conter caracteres de controle ou possível credencial.");
      }
      const { error } = await client.rpc("ksi_save_agent_memory", {
        p_user_id: userId,
        p_project: project,
        p_agent_id: agentId,
        p_memory: memory.trim(),
      });
      if (error) throw new Error("Não foi possível salvar a memória persistente do agente KSI.");
    },
  });
}
