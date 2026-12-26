import test from "node:test";
import assert from "node:assert/strict";
import { normalizeClaimedTask, uniqueUserIds, validateWorkerConfig, runWorkerCycle } from "./worker.mjs";

test("worker configuration requires HTTPS, service role and a strong shared secret", () => {
  const valid = validateWorkerConfig({
    SUPABASE_URL: "https://yhesbpspjprmeuehxwyp.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-placeholder",
    STINGER_WORKER_SECRET: "x".repeat(48),
  });
  assert.equal(valid.pollMs, 5000);
  assert.equal(valid.leaseSeconds, 300);
  assert.throws(() => validateWorkerConfig({
    SUPABASE_URL: "https://attacker.example",
    SUPABASE_SERVICE_ROLE_KEY: "key",
    STINGER_WORKER_SECRET: "x".repeat(48),
  }), /configured KSI Supabase project/);
  assert.throws(() => validateWorkerConfig({
    SUPABASE_URL: "http://yhesbpspjprmeuehxwyp.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "key",
    STINGER_WORKER_SECRET: "x".repeat(48),
  }), /HTTPS/);
  assert.throws(() => validateWorkerConfig({
    SUPABASE_URL: "https://yhesbpspjprmeuehxwyp.supabase.co",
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

test("worker claims a queued task and dispatches it once with the internal secret", async () => {
  const calls = [];
  const config = {
    supabaseUrl:"https://yhesbpspjprmeuehxwyp.supabase.co",
    serviceRoleKey:"service-role",
    workerSecret:"s".repeat(48),
    leaseSeconds:300,
  };
  const fakeFetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({url,init});
    if (url.pathname.endsWith("/rest/v1/stinger_tasks") && url.searchParams.get("state") === "in.(queued,retry_wait,checkpointed)") {
      return new Response(JSON.stringify([{user_id:"22222222-2222-4222-8222-222222222222"}]), {status:200});
    }
    if (url.pathname.endsWith("/rest/v1/stinger_tasks") && url.searchParams.get("state") === "eq.running") {
      return new Response("[]", {status:200});
    }
    if (url.pathname.endsWith("/rpc/ksi_claim_stinger_task")) {
      return new Response(JSON.stringify([{
        id:"11111111-1111-4111-8111-111111111111",
        user_id:"22222222-2222-4222-8222-222222222222",
        lease_token:"33333333-3333-4333-8333-333333333333",
        state:"running",
      }]), {status:200});
    }
    if (url.pathname.endsWith("/functions/v1/command-center")) {
      const action = JSON.parse(init.body).action;
      if (action === "worker-ready") return new Response(JSON.stringify({ ready: true }), { status: 200 });
      return new Response("{}", { status: 200 });
    }
    return new Response("not found", {status:404});
  };
  assert.equal(await runWorkerCycle(config, fakeFetch), 1);
  assert.equal(calls.length, 5);
  assert.equal(JSON.parse(calls[0].init.body).action, "worker-ready");
  assert.equal(calls[4].init.headers["x-stinger-worker-secret"], config.workerSecret);
  assert.equal(JSON.parse(calls[4].init.body).action, "worker-process");
});

test("worker scans expired leases even when the user has no queued tasks", async () => {
  const calls = [];
  const userId = "22222222-2222-4222-8222-222222222222";
  const config = {
    supabaseUrl:"https://yhesbpspjprmeuehxwyp.supabase.co",
    serviceRoleKey:"service-role",
    workerSecret:"s".repeat(48),
    leaseSeconds:300,
  };
  const fakeFetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({url,init});
    if (url.pathname.endsWith("/rest/v1/stinger_tasks") && url.searchParams.get("state") === "in.(queued,retry_wait,checkpointed)") {
      return new Response("[]", {status:200});
    }
    if (url.pathname.endsWith("/rest/v1/stinger_tasks") && url.searchParams.get("state") === "eq.running") {
      assert.match(url.searchParams.get("or") ?? "", /lease_until\.is\.null/);
      assert.match(url.searchParams.get("or") ?? "", /lease_until\.lte\./);
      return new Response(JSON.stringify([{user_id:userId}]), {status:200});
    }
    if (url.pathname.endsWith("/functions/v1/command-center")) {
      return new Response(JSON.stringify({ ready: true }), { status: 200 });
    }
    if (url.pathname.endsWith("/rpc/ksi_claim_stinger_task")) return new Response("[]", {status:200});
    return new Response("not found", {status:404});
  };
  assert.equal(await runWorkerCycle(config, fakeFetch), 0);
  assert.equal(calls.filter(call => call.url.pathname.endsWith("/rpc/ksi_claim_stinger_task")).length, 1);
});

test("worker stops claiming additional tasks after shutdown is requested", async () => {
  const calls = [];
  const config = {
    supabaseUrl:"https://yhesbpspjprmeuehxwyp.supabase.co",
    serviceRoleKey:"service-role",
    workerSecret:"s".repeat(48),
    leaseSeconds:300,
  };
  const userA = "22222222-2222-4222-8222-222222222222";
  const userB = "44444444-4444-4444-8444-444444444444";
  const fakeFetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({url,init});
    if (url.pathname.endsWith("/rest/v1/stinger_tasks") && url.searchParams.get("state") === "in.(queued,retry_wait,checkpointed)") {
      return new Response(JSON.stringify([{user_id:userA},{user_id:userB}]), {status:200});
    }
    if (url.pathname.endsWith("/rest/v1/stinger_tasks") && url.searchParams.get("state") === "eq.running") {
      return new Response("[]", {status:200});
    }
    if (url.pathname.endsWith("/rpc/ksi_claim_stinger_task")) {
      return new Response(JSON.stringify([{
        id:"11111111-1111-4111-8111-111111111111",
        user_id:userA,
        lease_token:"33333333-3333-4333-8333-333333333333",
        state:"running",
      }]), {status:200});
    }
    if (url.pathname.endsWith("/functions/v1/command-center")) return new Response("{}", {status:200});
    return new Response("not found", {status:404});
  };
  const shouldStop = () => calls.some(call =>
    call.url.pathname.endsWith("/functions/v1/command-center") &&
    JSON.parse(call.init.body).action === "worker-process"
  );
  assert.equal(await runWorkerCycle(config, fakeFetch, shouldStop), 1);
  assert.equal(calls.filter(call => call.url.pathname.endsWith("/rpc/ksi_claim_stinger_task")).length, 1);
  assert.equal(calls.filter(call => call.url.pathname.endsWith("/functions/v1/command-center")).length, 1);
});


test("worker never re-dispatches a task when the execution response is uncertain", async () => {
  const calls = [];
  const config = {
    supabaseUrl: "https://yhesbpspjprmeuehxwyp.supabase.co",
    serviceRoleKey: "service-role",
    workerSecret: "s".repeat(48),
    leaseSeconds: 300,
  };
  const userId = "22222222-2222-4222-8222-222222222222";
  const taskId = "11111111-1111-4111-8111-111111111111";
  const fakeFetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    if (url.pathname.endsWith("/rest/v1/stinger_tasks") &&
        url.searchParams.get("state") === "in.(queued,retry_wait,checkpointed)") {
      return new Response(JSON.stringify([{ user_id: userId }]), { status: 200 });
    }
    if (url.pathname.endsWith("/rest/v1/stinger_tasks") &&
        url.searchParams.get("state") === "eq.running") {
      return new Response("[]", { status: 200 });
    }
    if (url.pathname.endsWith("/rpc/ksi_claim_stinger_task")) {
      return new Response(JSON.stringify([{
        id: taskId,
        user_id: userId,
        lease_token: "33333333-3333-4333-8333-333333333333",
        state: "running",
      }]), { status: 200 });
    }
    if (url.pathname.endsWith("/functions/v1/command-center")) {
      if (JSON.parse(init.body).action === "worker-ready") {
        return new Response(JSON.stringify({ ready: true }), { status: 200 });
      }
      return new Response("execution outcome unknown", { status: 503 });
    }
    return new Response("not found", { status: 404 });
  };

  await assert.rejects(() => runWorkerCycle(config, fakeFetch), /HTTP 503/);
  assert.equal(calls.filter(call => call.url.pathname.endsWith("/rpc/ksi_claim_stinger_task")).length, 1);
  const workerCalls = calls.filter(call => call.url.pathname.endsWith("/functions/v1/command-center"));
  assert.equal(workerCalls.length, 2);
  const dispatch = workerCalls.find(call => JSON.parse(call.init.body).action === "worker-process");
  assert.equal(JSON.parse(dispatch.init.body).taskId, taskId);
});


test("worker does not read or claim queue tasks when the server readiness gate is closed", async () => {
  const calls = [];
  const config = {
    supabaseUrl: "https://yhesbpspjprmeuehxwyp.supabase.co",
    serviceRoleKey: "service-role",
    workerSecret: "s".repeat(48),
    leaseSeconds: 300,
  };
  const fakeFetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    return new Response("worker disabled", { status: 503 });
  };

  await assert.rejects(
    () => runWorkerCycle(config, fakeFetch),
    /readiness check returned HTTP 503/
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.pathname.endsWith("/functions/v1/command-center"), true);
  assert.equal(JSON.parse(calls[0].init.body).action, "worker-ready");
});
