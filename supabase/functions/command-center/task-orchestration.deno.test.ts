import {
  buildStingerTaskTransition,
  canTransitionStingerTask,
  isStingerTaskState,
  sanitizeStingerProjectMemory,
  validateStingerCheckpoint,
  validateStingerTaskInput,
} from "./task-orchestration.ts";

Deno.test("STINGER task states enforce legal lifecycle transitions", () => {
  if (!isStingerTaskState("queued") || isStingerTaskState("unknown")) {
    throw new Error("Task state validator accepted an invalid state.");
  }
  if (!canTransitionStingerTask("queued", "planning")) {
    throw new Error("Queued task should be allowed to enter planning.");
  }
  for (const [from, to] of [
    ["completed", "running"],
    ["cancelled", "queued"],
    ["queued", "completed"],
    ["awaiting_confirmation", "completed"],
  ] as const) {
    if (canTransitionStingerTask(from, to)) {
      throw new Error(`Illegal task transition accepted: ${from} -> ${to}`);
    }
  }
  let rejected = false;
  try { buildStingerTaskTransition("completed", "running"); } catch { rejected = true; }
  if (!rejected) throw new Error("Transition helper accepted a terminal-state restart.");
});

Deno.test("STINGER task input validates repository, request and idempotency key", () => {
  const valid = validateStingerTaskInput({
    project: "owner/repository",
    request: "Review and improve the project",
    idempotencyKey: "ksi-task-20261210-000001",
  });
  if (valid.project !== "owner/repository") throw new Error("Valid task input was not normalized.");
  for (const project of ["../repo", "owner/..", "owner/name.git", "owner\\repo", "owner/name/extra"]) {
    let rejected = false;
    try { validateStingerTaskInput({ project, request: "Review this project", idempotencyKey: "ksi-task-20261210-000001" }); } catch { rejected = true; }
    if (!rejected) throw new Error(`Unsafe repository reference accepted: ${project}`);
  }
  for (const idempotencyKey of ["short", "contains spaces 123456", "bad/key/123456789"]) {
    let rejected = false;
    try { validateStingerTaskInput({ project: "owner/repository", request: "Review this project", idempotencyKey }); } catch { rejected = true; }
    if (!rejected) throw new Error("Malformed idempotency key was accepted.");
  }
});

Deno.test("STINGER checkpoints reject credentials, unsafe prototypes and oversized structures", () => {
  const valid = validateStingerCheckpoint({ phase: "planning", progress: 2, notes: ["safe"] });
  if (valid.phase !== "planning") throw new Error("Valid checkpoint was not preserved.");
  for (const checkpoint of [
    { api_key: "sensitive" },
    { note: "Authorization: Bearer abc123" },
    { private: "-----BEGIN RSA PRIVATE KEY-----" },
    new Date(),
    Object.fromEntries(Array.from({ length: 5_100 }, (_, i) => [`k${i}`, i])),
  ]) {
    let rejected = false;
    try { validateStingerCheckpoint(checkpoint); } catch { rejected = true; }
    if (!rejected) throw new Error("Unsafe checkpoint was accepted.");
  }
});

Deno.test("STINGER project memory redacts credentials and bounds content", () => {
  const memory = sanitizeStingerProjectMemory("Provider setup: api_key=super-secret-value; continue safely.");
  if (memory.includes("super-secret-value") || !memory.includes("[REDACTED]")) {
    throw new Error("Project memory did not redact a credential.");
  }
  let rejected = false;
  try { sanitizeStingerProjectMemory("x"); } catch { rejected = true; }
  if (!rejected) throw new Error("Too-short project memory was accepted.");
});
