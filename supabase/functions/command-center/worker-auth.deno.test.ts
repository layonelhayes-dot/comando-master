import { isAuthorizedStingerWorkerRequest } from "./worker-auth.ts";

const serviceKey = "service-role-key-placeholder-".padEnd(48, "x");
const workerSecret = "worker-secret-placeholder-".padEnd(48, "y");

function headers(overrides: Record<string, string> = {}) {
  return new Headers({
    Authorization: "Bearer " + serviceKey,
    apikey: serviceKey,
    "x-stinger-worker-secret": workerSecret,
    ...overrides,
  });
}

Deno.test("STINGER worker endpoint requires both independent server credentials", () => {
  if (!isAuthorizedStingerWorkerRequest(headers(), serviceKey, workerSecret)) {
    throw new Error("A request with both valid credentials must be accepted.");
  }
  if (isAuthorizedStingerWorkerRequest(headers({ Authorization: "Bearer wrong" }), serviceKey, workerSecret)) {
    throw new Error("An invalid bearer credential must be rejected.");
  }
  if (isAuthorizedStingerWorkerRequest(headers({ apikey: "wrong" }), serviceKey, workerSecret)) {
    throw new Error("An invalid API key must be rejected.");
  }
  if (isAuthorizedStingerWorkerRequest(headers({ "x-stinger-worker-secret": "wrong" }), serviceKey, workerSecret)) {
    throw new Error("An invalid worker secret must be rejected.");
  }
  if (isAuthorizedStingerWorkerRequest(headers({ "x-stinger-worker-secret": "" }), serviceKey, workerSecret)) {
    throw new Error("A missing worker secret must be rejected.");
  }
});
