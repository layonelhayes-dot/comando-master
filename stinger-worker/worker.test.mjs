import test from "node:test";
import assert from "node:assert/strict";
import { normalizeClaimedTask, uniqueUserIds, validateWorkerConfig, runWorkerCycle } from "./worker.mjs";

test("worker configuration requires HTTPS, service role and a strong shared secret", () => {
  const valid = validateWorkerConfig({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-placeholder",
    STINGER_WORKER_SECRET: "x".repeat(48),
  });
  assert.equal(valid.pollMs, 5000);
  assert.equal(valid.leaseSeconds, 300);
  assert.throws(() => validateWorkerConfig({
    SUPABASE_URL: "http://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "key",
    STINGER_WORKER_SECRET: "x".repeat(48),
  }), /HTTPS/);
  assert.throws(() => validateWorkerConfig({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "key",
    STINGER_WORKER_SECRET: "short",
  }), /32 characters/);
});

test("worker deduplicates users and rejects malformed claimed tasks", () => {
  assert.deepEqual(uniqueUserIds([{user_id:"a"},{user_id:"a"},{user_id:"b"},{user_id:null}]), ["a","b"]);
  assert.equal(normalizeClaimedTask([]), null);
  assert.equal(normalizeClaimedTask([{id:"bad"}]), null);
  assert.deepEqual(normalizeClaimedTask([{
    id:"11111111-1111-4111-8111-111111111111",
    user_id:"22222222-2222-4222-8222-222222222222",
    lease_token:"33333333-3333-4333-8333-333333333333",
    state:"running",
  }]), {
    id:"11111111-1111-4111-8111-111111111111",
    userId:"22222222-2222-4222-8222-222222222222",
    leaseToken:"33333333-3333-4333-8333-333333333333",
  });
});

test("worker claims a task and dispatches it once with the internal secret", async () => {
  const calls = [];
  const config = {
    supabaseUrl:"https://example.supabase.co",
    serviceRoleKey:"service-role",
    workerSecret:"s".repeat(48),
    leaseSeconds:300,
  };
  const fakeFetch = async (url, init = {}) => {
    calls.push({url:String(url),init});
    if (String(url).includes("/rest/v1/stinger_tasks?")) {
      return new Response(JSON.stringify([{user_id:"22222222-2222-4222-8222-222222222222"}]), {status:200});
    }
    if (String(url).endsWith("/rpc/ksi_claim_stinger_task")) {
      return new Response(JSON.stringify([{
        id:"11111111-1111-4111-8111-111111111111",
        user_id:"22222222-2222-4222-8222-222222222222",
        lease_token:"33333333-3333-4333-8333-333333333333",
        state:"running",
      }]), {status:200});
    }
    if (String(url).endsWith("/functions/v1/command-center")) return new Response("{}", {status:200});
    return new Response("not found", {status:404});
  };
  assert.equal(await runWorkerCycle(config, fakeFetch), 1);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].init.headers["x-stinger-worker-secret"], config.workerSecret);
  assert.equal(JSON.parse(calls[2].init.body).action, "worker-process");
});

test("worker stops claiming additional tasks after shutdown is requested", async () => {
  const calls = [];
  const config = {
    supabaseUrl:"https://example.supabase.co",
    serviceRoleKey:"service-role",
    workerSecret:"s".repeat(48),
    leaseSeconds:300,
  };
  const userA = "22222222-2222-4222-8222-222222222222";
  const userB = "44444444-4444-4444-8444-444444444444";
  const fakeFetch = async (url, init = {}) => {
    calls.push({url:String(url),init});
    if (String(url).includes("/rest/v1/stinger_tasks?")) {
      return new Response(JSON.stringify([{user_id:userA},{user_id:userB}]), {status:200});
    }
    if (String(url).endsWith("/rpc/ksi_claim_stinger_task")) {
      return new Response(JSON.stringify([{
        id:"11111111-1111-4111-8111-111111111111",
        user_id:userA,
        lease_token:"33333333-3333-4333-8333-333333333333",
        state:"running",
      }]), {status:200});
    }
    if (String(url).endsWith("/functions/v1/command-center")) return new Response("{}", {status:200});
    return new Response("not found", {status:404});
  };
  const shouldStop = () => calls.some(call => call.url.endsWith("/functions/v1/command-center"));
  assert.equal(await runWorkerCycle(config, fakeFetch, shouldStop), 1);
  assert.equal(calls.filter(call => call.url.endsWith("/rpc/ksi_claim_stinger_task")).length, 1);
  assert.equal(calls.filter(call => call.url.endsWith("/functions/v1/command-center")).length, 1);
});
