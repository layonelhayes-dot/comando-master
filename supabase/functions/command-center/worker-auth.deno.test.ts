import { isAuthorizedStingerWorkerRequest, resolveStingerWorkerApiKey } from "./worker-auth.ts";

const secretApiKey = "sb_secret_" + "s".repeat(40);
const legacyServiceRoleKey = "eyJhbGciOiJIUzI1NiJ9.payload.signature-placeholder";
const workerSecret = "worker-secret-placeholder-".padEnd(48, "y");

function headers(overrides: Record<string, string> = {}) {
  return new Headers({
    apikey: secretApiKey,
    "x-stinger-worker-secret": workerSecret,
    ...overrides,
  });
}

Deno.test("STINGER worker endpoint accepts the modern secret API key and independent worker secret", () => {
  if (!isAuthorizedStingerWorkerRequest(headers(), secretApiKey, workerSecret)) {
    throw new Error("A request with both valid credentials must be accepted.");
  }
  if (isAuthorizedStingerWorkerRequest(headers({ apikey: "wrong" }), secretApiKey, workerSecret)) {
    throw new Error("An invalid API key must be rejected.");
  }
  if (isAuthorizedStingerWorkerRequest(headers({ "x-stinger-worker-secret": "wrong" }), secretApiKey, workerSecret)) {
    throw new Error("An invalid worker secret must be rejected.");
  }
  if (isAuthorizedStingerWorkerRequest(headers({ "x-stinger-worker-secret": "" }), secretApiKey, workerSecret)) {
    throw new Error("A missing worker secret must be rejected.");
  }
  if (isAuthorizedStingerWorkerRequest(
    new Headers({ Authorization: "Bearer " + secretApiKey, "x-stinger-worker-secret": workerSecret }),
    secretApiKey,
    workerSecret,
  )) {
    throw new Error("A secret key in Authorization without the apikey header must be rejected.");
  }
});

Deno.test("STINGER resolves the modern default Supabase secret key before legacy fallback", () => {
  const modern = resolveStingerWorkerApiKey({
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: secretApiKey, another: "ignored" }),
    SUPABASE_SERVICE_ROLE_KEY: legacyServiceRoleKey,
  });
  if (modern !== secretApiKey) throw new Error("The modern default secret key must take precedence.");

  const legacy = resolveStingerWorkerApiKey({ SUPABASE_SERVICE_ROLE_KEY: legacyServiceRoleKey });
  if (legacy !== legacyServiceRoleKey) throw new Error("The legacy service_role key must remain supported.");
});
