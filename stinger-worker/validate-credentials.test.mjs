import test from "node:test";
import assert from "node:assert/strict";
import { validateWorkerCredentials } from "./validate-credentials.mjs";

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const serviceRole = "eyJhbGciOiJIUzI1NiJ9." + base64url({ role: "service_role", iss: "supabase" }) + ".signature-placeholder";
const valid = {
  SUPABASE_URL: "https://yhesbpspjprmeuehxwyp.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: serviceRole,
  STINGER_WORKER_SECRET: "independent-worker-secret-with-32-plus-characters",
};

test("accepts a clean HTTPS project URL, service_role JWT claim, and independent worker secret", () => {
  assert.equal(validateWorkerCredentials(valid), true);
});

test("rejects missing credentials", () => {
  assert.throws(() => validateWorkerCredentials({ ...valid, STINGER_WORKER_SECRET: "" }), /missing/);
});

test("rejects HTTPS URLs that do not belong to the configured KSI Supabase project", () => {
  assert.throws(() => validateWorkerCredentials({ ...valid, SUPABASE_URL: "https://attacker.example" }), /configured KSI Supabase project/);
});

test("rejects non-HTTPS project URLs", () => {
  assert.throws(() => validateWorkerCredentials({ ...valid, SUPABASE_URL: "http://example-project.supabase.co" }), /HTTPS/);
});

test("rejects URLs containing credentials or paths", () => {
  assert.throws(() => validateWorkerCredentials({ ...valid, SUPABASE_URL: "https://user:pass@example-project.supabase.co/path" }), /clean HTTPS/);
});

test("rejects a publishable or secret API key in place of the legacy service_role JWT", () => {
  assert.throws(() => validateWorkerCredentials({ ...valid, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_this_is_a_long_fake_value_that_is_not_a_jwt" }), /legacy service_role JWT/);
});

test("rejects a JWT without the service_role claim", () => {
  const anon = "eyJhbGciOiJIUzI1NiJ9." + base64url({ role: "anon" }) + ".signature-placeholder";
  assert.throws(() => validateWorkerCredentials({ ...valid, SUPABASE_SERVICE_ROLE_KEY: anon }), /service_role claim/);
});

test("rejects whitespace in the service-role credential", () => {
  assert.throws(() => validateWorkerCredentials({ ...valid, SUPABASE_SERVICE_ROLE_KEY: serviceRole + " " }), /malformed/);
});

test("rejects whitespace in the worker secret", () => {
  assert.throws(() => validateWorkerCredentials({ ...valid, STINGER_WORKER_SECRET: valid.STINGER_WORKER_SECRET + " " }), /at least 32/);
});

test("rejects a short worker secret", () => {
  assert.throws(() => validateWorkerCredentials({ ...valid, STINGER_WORKER_SECRET: "too-short" }), /at least 32/);
});

test("rejects reuse of the service-role credential as the worker secret", () => {
  assert.throws(() => validateWorkerCredentials({ ...valid, STINGER_WORKER_SECRET: serviceRole }), /independent/);
});
