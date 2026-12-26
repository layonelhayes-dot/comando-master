import { setTimeout as sleep } from "node:timers/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_POLL_MS = 5000;
const DEFAULT_LEASE_SECONDS = 300;
const MAX_USERS_PER_CYCLE = 50;

export function validateWorkerConfig(env) {
  const supabaseUrl = typeof env.SUPABASE_URL === "string" ? env.SUPABASE_URL.trim().replace(/\/$/, "") : "";
  const serviceRoleKey = typeof env.SUPABASE_SERVICE_ROLE_KEY === "string" ? env.SUPABASE_SERVICE_ROLE_KEY.trim() : "";
  const workerSecret = typeof env.STINGER_WORKER_SECRET === "string" ? env.STINGER_WORKER_SECRET.trim() : "";
  let parsed;
  try { parsed = new URL(supabaseUrl); } catch { throw new Error("SUPABASE_URL must be a valid HTTPS URL."); }
  if (parsed.protocol !== "https:") throw new Error("SUPABASE_URL must use HTTPS.");
  if (parsed.hostname.toLowerCase() !== "yhesbpspjprmeuehxwyp.supabase.co" || parsed.username || parsed.password || parsed.search || parsed.hash || (parsed.pathname !== "/" && parsed.pathname !== "")) {
    throw new Error("SUPABASE_URL does not match the configured KSI Supabase project.");
  }
  if (!serviceRoleKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required.");
  if (workerSecret.length < 32) throw new Error("STINGER_WORKER_SECRET must contain at least 32 characters.");
  const pollMs = Number(env.STINGER_WORKER_POLL_MS ?? DEFAULT_POLL_MS);
  if (!Number.isInteger(pollMs) || pollMs < 1000 || pollMs > 60000) throw new Error("STINGER_WORKER_POLL_MS must be between 1000 and 60000.");
  const leaseSeconds = Number(env.STINGER_WORKER_LEASE_SECONDS ?? DEFAULT_LEASE_SECONDS);
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 60 || leaseSeconds > 900) throw new Error("STINGER_WORKER_LEASE_SECONDS must be between 60 and 900.");
  return { supabaseUrl, serviceRoleKey, workerSecret, pollMs, leaseSeconds };
}

export function uniqueUserIds(rows, maxUsers = MAX_USERS_PER_CYCLE) {
  if (!Number.isInteger(maxUsers) || maxUsers < 1 || maxUsers > MAX_USERS_PER_CYCLE) {
    throw new Error("maxUsers must be an integer between 1 and " + MAX_USERS_PER_CYCLE + ".");
  }
  if (!Array.isArray(rows)) return [];
  return [...new Set(rows.map(row => row && typeof row.user_id === "string" ? row.user_id : "").filter(Boolean))]
    .slice(0, maxUsers);
}

export function normalizeClaimedTask(payload) {
  const task = Array.isArray(payload) ? payload[0] : payload;
  if (!task || typeof task !== "object" || Array.isArray(task)) return null;
  if (typeof task.id !== "string" || !/^[0-9a-f-]{36}$/i.test(task.id)) return null;
  if (typeof task.user_id !== "string" || !/^[0-9a-f-]{36}$/i.test(task.user_id)) return null;
  if (typeof task.lease_token !== "string" || !/^[0-9a-f-]{36}$/i.test(task.lease_token)) return null;
  if (task.state !== "running") return null;
  return { id: task.id, userId: task.user_id, leaseToken: task.lease_token };
}

async function requestJson(fetchImpl, url, init, label) {
  const response = await fetchImpl(url, init);
  if (!response.ok) throw new Error(label + " failed with HTTP " + response.status + ".");
  return response.status === 204 ? null : response.json();
}

export async function runWorkerCycle(config, fetchImpl = fetch, shouldStop = () => false, maxUsersPerCycle = MAX_USERS_PER_CYCLE) {
  if (!Number.isInteger(maxUsersPerCycle) || maxUsersPerCycle < 1 || maxUsersPerCycle > MAX_USERS_PER_CYCLE) {
    throw new Error("maxUsersPerCycle must be an integer between 1 and " + MAX_USERS_PER_CYCLE + ".");
  }
  const restHeaders = {
    apikey: config.serviceRoleKey,
    Authorization: "Bearer " + config.serviceRoleKey,
    "Content-Type": "application/json",
  };

  // Confirm the server-side worker gate before reading or claiming any queue item.
  const readinessResponse = await fetchImpl(config.supabaseUrl + "/functions/v1/command-center", {
    method: "POST",
    headers: {
      ...restHeaders,
      "x-stinger-worker-secret": config.workerSecret,
    },
    body: JSON.stringify({ action: "worker-ready" }),
    signal: AbortSignal.timeout(15000),
  });
  if (!readinessResponse.ok) {
    throw new Error("STINGER worker readiness check returned HTTP " + readinessResponse.status + ".");
  }

  const now = new Date().toISOString();
  const queueUrl = new URL(config.supabaseUrl + "/rest/v1/stinger_tasks");
  queueUrl.searchParams.set("select", "user_id");
  queueUrl.searchParams.set("state", "in.(queued,retry_wait,checkpointed)");
  queueUrl.searchParams.set("available_at", "lte." + now);
  queueUrl.searchParams.set("order", "available_at.asc,created_at.asc");
  queueUrl.searchParams.set("limit", String(maxUsersPerCycle));

  // Expired running tasks must also reach ksi_claim_stinger_task so its
  // transaction can mark uncertain work as failed/review-required. Without
  // this independent scan, a user's orphaned lease can remain "running"
  // forever when that user has no other queued task.
  const expiredLeaseUrl = new URL(config.supabaseUrl + "/rest/v1/stinger_tasks");
  expiredLeaseUrl.searchParams.set("select", "user_id");
  expiredLeaseUrl.searchParams.set("state", "eq.running");
  expiredLeaseUrl.searchParams.set("or", "(lease_until.is.null,lease_until.lte." + now + ")");
  expiredLeaseUrl.searchParams.set("order", "lease_until.asc,created_at.asc");
  expiredLeaseUrl.searchParams.set("limit", String(maxUsersPerCycle));

  const [queuedRows, expiredLeaseRows] = await Promise.all([
    requestJson(fetchImpl, queueUrl, { headers: restHeaders, signal: AbortSignal.timeout(15000) }, "Queue read"),
    requestJson(fetchImpl, expiredLeaseUrl, { headers: restHeaders, signal: AbortSignal.timeout(15000) }, "Expired lease read"),
  ]);
  const queuedUsers = Array.isArray(queuedRows) ? queuedRows : [];
  const expiredLeaseUsers = Array.isArray(expiredLeaseRows) ? expiredLeaseRows : [];
  // Process expired leases first, then normal queue users. The SQL claim RPC
  // performs cleanup and claiming atomically for each user.
  const userIds = uniqueUserIds([...expiredLeaseUsers, ...queuedUsers], maxUsersPerCycle);

  let processed = 0;
  for (const userId of userIds) {
    if (shouldStop()) break;
    const claimPayload = await requestJson(fetchImpl, config.supabaseUrl + "/rest/v1/rpc/ksi_claim_stinger_task", {
      method: "POST",
      headers: restHeaders,
      body: JSON.stringify({ p_user_id: userId, p_lease_seconds: config.leaseSeconds }),
      signal: AbortSignal.timeout(15000),
    }, "Task claim");
    const task = normalizeClaimedTask(claimPayload);
    if (!task) continue;
    const response = await fetchImpl(config.supabaseUrl + "/functions/v1/command-center", {
      method: "POST",
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: "Bearer " + config.serviceRoleKey,
        "Content-Type": "application/json",
        "x-stinger-worker-secret": config.workerSecret,
      },
      body: JSON.stringify({ action: "worker-process", taskId: task.id, leaseToken: task.leaseToken }),
      signal: AbortSignal.timeout(240000),
    });
    if (!response.ok) {
      // The Edge Function owns finalization. A timeout or lost response is not
      // replayed here; the lease reconciler marks uncertain work for review.
      throw new Error("STINGER task " + task.id + " processing request returned HTTP " + response.status + ".");
    }
    processed++;
  }
  return processed;
}

export async function runWorker(config, { fetchImpl = fetch, log = () => {}, shouldStop = () => false } = {}) {
  while (!shouldStop()) {
    try {
      const processed = await runWorkerCycle(config, fetchImpl, shouldStop);
      if (processed > 0) log("Processed " + processed + " STINGER task(s).");
    } catch (error) {
      const message = error instanceof Error ? error.message.replace(/(?:Bearer|token|secret|key)\s+\S+/gi, "[REDACTED]").slice(0, 240) : "Unknown worker error.";
      log("Worker cycle failed: " + message);
    }
    if (!shouldStop()) await sleep(config.pollMs);
  }
}

async function main() {
  const config = validateWorkerConfig(process.env);
  let stopping = false;
  const stop = signal => {
    if (!stopping) console.log("Received " + signal + "; stopping after the current cycle.");
    stopping = true;
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));
  console.log("STINGER worker started; polling interval " + config.pollMs + "ms.");
  await runWorker(config, { log: console.log, shouldStop: () => stopping });
  console.log("STINGER worker stopped.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : "STINGER worker failed to start.");
    process.exitCode = 1;
  });
}
