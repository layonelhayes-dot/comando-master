import test from "node:test";
import assert from "node:assert/strict";
import { runWorkerOnce } from "./run-once.mjs";

const env = {
  SUPABASE_URL: "https://yhesbpspjprmeuehxwyp.supabase.co",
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
  assert.equal(calls.length, 3);
  assert.equal(calls[0].pathname.endsWith("/functions/v1/command-center"), true);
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


test("scheduled one-shot runner processes at most one user candidate per invocation", async () => {
  const calls = [];
  const firstUser = "22222222-2222-4222-8222-222222222222";
  const secondUser = "44444444-4444-4444-8444-444444444444";
  const fakeFetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    if (url.pathname.endsWith("/rest/v1/stinger_tasks") &&
        url.searchParams.get("state") === "in.(queued,retry_wait,checkpointed)") {
      assert.equal(url.searchParams.get("limit"), "1");
      return new Response(JSON.stringify([{ user_id: firstUser }, { user_id: secondUser }]), { status: 200 });
    }
    if (url.pathname.endsWith("/rest/v1/stinger_tasks") &&
        url.searchParams.get("state") === "eq.running") {
      assert.equal(url.searchParams.get("limit"), "1");
      return new Response("[]", { status: 200 });
    }
    if (url.pathname.endsWith("/rpc/ksi_claim_stinger_task")) {
      assert.equal(JSON.parse(init.body).p_user_id, firstUser);
      return new Response(JSON.stringify([{
        id: "11111111-1111-4111-8111-111111111111",
        user_id: firstUser,
        lease_token: "33333333-3333-4333-8333-333333333333",
        state: "running",
      }]), { status: 200 });
    }
    if (url.pathname.endsWith("/functions/v1/command-center")) {
      return new Response("{}", { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };

  const dispatched = await runWorkerOnce(env, { fetchImpl: fakeFetch });
  assert.equal(dispatched, 1);
  assert.equal(calls.filter(call => call.url.pathname.endsWith("/rpc/ksi_claim_stinger_task")).length, 1);
  const workerCalls = calls.filter(call => call.url.pathname.endsWith("/functions/v1/command-center"));
  assert.equal(workerCalls.filter(call => JSON.parse(call.init.body).action === "worker-ready").length, 1);
  assert.equal(workerCalls.filter(call => JSON.parse(call.init.body).action === "worker-process").length, 1);
});
