import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { createSupabaseAgentMemory, type AgentMemorySupabaseClient } from "./agent-memory.ts";

const USER_ID = "123e4567-e89b-42d3-a456-426614174000";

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
  const result = await memory.load("ksi-programmer", USER_ID, "owner/repo");
  assertEquals(selected, "memory");
  assertEquals(filters, [["agent_id", "ksi-programmer"], ["user_id", USER_ID], ["project", "owner/repo"]]);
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
  await memory.save("ksi-test-engineer", USER_ID, "owner/repo", "Sempre incluir teste negativo.");
  assertEquals(rpcName, "ksi_save_agent_memory");
  assertEquals(args.p_user_id, USER_ID);
  assertEquals(args.p_agent_id, "ksi-test-engineer");
  assertEquals(args.p_project, "owner/repo");
  await assertRejects(() => memory.save("ksi-test-engineer", USER_ID, "owner/repo", "api_key=supersecret"));
  await assertRejects(() => memory.save("ksi-test-engineer", USER_ID, "owner/repo", "ghp_123456789012345678901234"));
  await assertRejects(() => memory.save("ksi-test-engineer", USER_ID, "owner/repo", "eyJabcdefghijk.abcdefghijk.abcdefghijk"));
  const fineGrainedGithubToken = String.fromCharCode(103, 105, 116, 104, 117, 98, 95, 112, 97, 116, 95) + "123456789012345678901234567890";
  const cloudAccessId = String.fromCharCode(65, 75, 73, 65) + "1234567890ABCDEF";
  const nvidiaToken = String.fromCharCode(110, 118, 97, 112, 105, 45) + "123456789012345678901234567890";
  await assertRejects(() => memory.save("ksi-test-engineer", USER_ID, "owner/repo", fineGrainedGithubToken));
  await assertRejects(() => memory.save("ksi-test-engineer", USER_ID, "owner/repo", cloudAccessId));
  await assertRejects(() => memory.save("ksi-test-engineer", USER_ID, "owner/repo", nvidiaToken));
});

Deno.test("rejeita UUID inválido e projetos com segmentos de travessia", async () => {
  const client = { from() { throw new Error("database must not be called"); }, async rpc() { return { data: null, error: null }; } } as unknown as AgentMemorySupabaseClient;
  const memory = createSupabaseAgentMemory(client);
  await assertRejects(() => memory.load("ksi-programmer", "user-1", "owner/repo"));
  await assertRejects(() => memory.load("ksi-programmer", USER_ID, "owner/.."));
  await assertRejects(() => memory.load("ksi-programmer", USER_ID, "../other"));
});

Deno.test("filtra registros sensíveis mesmo se retornados pelo banco", async () => {
  const query = {
    eq() { return this; },
    order() { return this; },
    async limit() {
      return { data: [
        { memory: "resumo seguro" },
        { memory: "api_key=secret-value" },
        { memory: String.fromCharCode(103, 105, 116, 104, 117, 98, 95, 112, 97, 116, 95) + "123456789012345678901234567890" },
        { memory: String.fromCharCode(65, 75, 73, 65) + "1234567890ABCDEF" },
      ], error: null };
    },
  };
  const client = {
    from() { return { select() { return query; } }; },
    async rpc() { return { data: null, error: null }; },
  } as unknown as AgentMemorySupabaseClient;
  const result = await createSupabaseAgentMemory(client).load("ksi-programmer", USER_ID, "owner/repo");
  assertEquals(result, ["resumo seguro"]);
});
