import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { createSupabaseAgentMemory, type AgentMemorySupabaseClient } from "./agent-memory.ts";

Deno.test("carrega memória apenas no escopo exato do agente, usuário e projeto", async () => {
  const filters: Array<[string, string]> = [];
  let selected = "";
  const query = {
    eq(column: string, value: string) { filters.push([column, value]); return this; },
    order() { return this; },
    async limit(count: number) {
      assertEquals(count, 8);
      return { data: [{ memory: "Resumo útil" }, { memory: "Preferência de testes" }], error: null };
    },
  };
  const client = {
    from(table: string) {
      assertEquals(table, "ksi_agent_memories");
      return { select(columns: string) { selected = columns; return query; } };
    },
    async rpc() { return { data: null, error: null }; },
  } as unknown as AgentMemorySupabaseClient;
  const memory = createSupabaseAgentMemory(client);
  const result = await memory.load("ksi-programmer", "user-1", "owner/repo");
  assertEquals(selected, "memory");
  assertEquals(filters, [["agent_id", "ksi-programmer"], ["user_id", "user-1"], ["project", "owner/repo"]]);
  assertEquals(result, ["Resumo útil", "Preferência de testes"]);
});

Deno.test("salva memória por RPC e nunca envia conteúdo de credencial", async () => {
  let rpcName = "";
  let args: Record<string, unknown> = {};
  const client = {
    from() { throw new Error("load not expected"); },
    async rpc(name: string, input: Record<string, unknown>) {
      rpcName = name; args = input; return { data: "saved", error: null };
    },
  } as unknown as AgentMemorySupabaseClient;
  const memory = createSupabaseAgentMemory(client);
  await memory.save("ksi-test-engineer", "user-1", "owner/repo", "Sempre incluir teste negativo.");
  assertEquals(rpcName, "ksi_save_agent_memory");
  assertEquals(args.p_agent_id, "ksi-test-engineer");
  assertEquals(args.p_project, "owner/repo");
  await assertRejects(() => memory.save("ksi-test-engineer", "user-1", "owner/repo", "api_key=supersecret"));
});

Deno.test("não carrega memória com escopo inválido", async () => {
  const client = { from() { throw new Error("database must not be called"); }, async rpc() { return { data: null, error: null }; } } as unknown as AgentMemorySupabaseClient;
  const memory = createSupabaseAgentMemory(client);
  await assertRejects(() => memory.load("ksi-programmer", "user-1", "../other/repo"));
});
