import test from "node:test";
import assert from "node:assert/strict";
import { runWorkerOnce } from "./run-once.mjs";

const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-placeholder",
  STINGER_WORKER_SECRET: "s".repeat(48),
};

test("one-shot runner validates configuration and completes one queue scan", async () => {
  const calls = [];
  const logs = [];
  const fakeFetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    return new Response("[]", { status: 200 });
  };

  const dispatched = await runWorkerOnce(env, {
    fetchImpl: fakeFetch,
    log: message => logs.push(message),
  });

  assert.equal(dispatched, 0);
  assert.equal(calls.length, 2);
  assert.match(logs[0], /one-shot cycle completed; tasks dispatched: 0/);
});

test("one-shot runner rejects missing credentials before making network requests", async () => {
  let networkCalls = 0;
  await assert.rejects(
    runWorkerOnce({ SUPABASE_URL: env.SUPABASE_URL }, {
      fetchImpl: async () => {
        networkCalls++;
        return new Response("[]", { status: 200 });
      },
    }),
    /SUPABASE_SERVICE_ROLE_KEY is required/,
  );
  assert.equal(networkCalls, 0);
});
