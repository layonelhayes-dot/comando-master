import { createClient } from "@supabase/supabase-js";

const required = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "STINGER_WORKER_SECRET"];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
}

const supabaseUrl = process.env.SUPABASE_URL.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const workerSecret = process.env.STINGER_WORKER_SECRET;
const pollIntervalMs = boundedInteger(process.env.STINGER_WORKER_POLL_INTERVAL_MS, 5000, 1000, 60000);
const leaseSeconds = 900;
const heartbeatIntervalMs = 30000;
const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let stopping = false;
let activeTask = null;

function boundedInteger(value, fallback, min, max) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function log(event, fields = {}) {
  // Never log prompts, task payloads, tokens, secrets, or provider responses.
  process.stdout.write(JSON.stringify({ timestamp: new Date().toISOString(), event, ...fields }) + "\n");
}

async function getCandidateUserIds() {
  const { data, error } = await supabase
    .from("stinger_tasks")
    .select("user_id,state,lease_until")
    .in("state", ["queued", "retry_wait", "checkpointed", "running"])
    .order("created_at", { ascending: true })
    .limit(250);

  if (error) throw new Error("Unable to inspect the durable STINGER task queue.");
  return [...new Set((data ?? []).filter(row => row.state !== "running" || (row.lease_until && Date.parse(row.lease_until) <= Date.now())).map(row => row.user_id).filter(Boolean))];
}

async function claimNextTask() {
  const userIds = await getCandidateUserIds();
  for (const userId of userIds) {
    const { data, error } = await supabase.rpc("ksi_claim_stinger_task", {
      p_user_id: userId,
      p_lease_seconds: leaseSeconds,
    });
    if (error) throw new Error("Unable to claim a durable STINGER task.");
    const task = Array.isArray(data) ? data[0] : null;
    if (task) return task;
  }
  return null;
}

async function renewLease(task) {
  const now = new Date();
  const { data, error } = await supabase
    .from("stinger_tasks")
    .update({
      lease_until: new Date(now.getTime() + leaseSeconds * 1000).toISOString(),
      updated_at: now.toISOString(),
    })
    .eq("id", task.id)
    .eq("user_id", task.user_id)
    .eq("attempts", task.attempts)
    .eq("state", "running")
    .gt("lease_until", now.toISOString())
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error("The STINGER task lease is no longer owned by this worker attempt.");
  }
}

async function scheduleTransportRetry(task, reason) {
  if (task.attempts >= task.max_attempts) return;
  const delaySeconds = Math.min(300, 15 * (2 ** Math.max(0, task.attempts - 1)));
  const availableAt = new Date(Date.now() + delaySeconds * 1000).toISOString();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("stinger_tasks")
    .update({
      state: "retry_wait",
      step: "retry_wait",
      available_at: availableAt,
      evidence: { error: reason, retryable: true, retryDelaySeconds: delaySeconds },
      lease_until: null,
      updated_at: now,
    })
    .eq("id", task.id)
    .eq("user_id", task.user_id)
    .eq("attempts", task.attempts)
    .eq("state", "running")
    .gt("lease_until", now)
    .select("id")
    .maybeSingle();
  if (error) {
    log("task_retry_schedule_failed", { taskId: task.id, attempt: task.attempts });
    return;
  }
  if (data) log("task_retry_scheduled", { taskId: task.id, attempt: task.attempts, delaySeconds });
}

async function executeTask(task) {
  const controller = new AbortController();
  activeTask = { id: task.id, controller };
  log("task_claimed", { taskId: task.id, project: task.project, attempt: task.attempts });

  let heartbeatBusy = false;
  const heartbeat = setInterval(async () => {
    if (heartbeatBusy) return;
    heartbeatBusy = true;
    try {
      await renewLease(task);
    } catch {
      log("task_lease_lost", { taskId: task.id, attempt: task.attempts });
      clearInterval(heartbeat);
      controller.abort(new Error("STINGER task lease lost"));
    } finally {
      heartbeatBusy = false;
    }
  }, heartbeatIntervalMs);

  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/command-center`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": serviceKey,
        "Authorization": `Bearer ${serviceKey}`,
        "x-stinger-worker-secret": workerSecret,
      },
      body: JSON.stringify({
        action: "worker-execute",
        taskId: task.id,
        attempt: task.attempts,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      log("task_execution_rejected", { taskId: task.id, attempt: task.attempts, httpStatus: response.status });
      if (response.status === 429 || response.status >= 500) {
        await scheduleTransportRetry(task, `Worker execution HTTP ${response.status}`);
      }
      return;
    }

    const result = await response.json().catch(() => ({}));
    log("task_execution_finished", {
      taskId: task.id,
      attempt: task.attempts,
      state: result?.task?.state ?? "unknown",
    });
  } catch {
    // Abort immediately when lease ownership is lost or the service is shutting
    // down. The task remains recoverable after lease expiry; the deterministic
    // task branch lets the next attempt reconcile ambiguous GitHub operations.
    log(controller.signal.aborted ? "task_execution_aborted" : "task_execution_transport_error", {
      taskId: task.id,
      attempt: task.attempts,
    });
    if (!controller.signal.aborted) {
      await scheduleTransportRetry(task, "Worker execution transport failure");
    }
  } finally {
    clearInterval(heartbeat);
    activeTask = null;
  }
}

async function run() {
  log("worker_started", { pollIntervalMs, leaseSeconds });
  while (!stopping) {
    try {
      const task = await claimNextTask();
      if (task) {
        await executeTask(task);
        continue;
      }
    } catch {
      log("queue_poll_failed");
    }
    if (!stopping) await sleep(pollIntervalMs);
  }
  log("worker_stopped");
}

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  const activeTaskId = activeTask?.id ?? null;
  if (activeTask?.controller && !activeTask.controller.signal.aborted) {
    activeTask.controller.abort(new Error("STINGER worker is shutting down"));
  }
  log("shutdown_requested", { signal, activeTaskId });
}

process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
process.on("SIGINT", () => { void shutdown("SIGINT"); });

run().catch(() => {
  log("worker_fatal_error");
  process.exitCode = 1;
});
