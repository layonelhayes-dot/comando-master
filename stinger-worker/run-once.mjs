import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runWorkerCycle, validateWorkerConfig } from "./worker.mjs";

/**
 * Executes exactly one bounded queue scan.
 * Intended for manually approved or scheduled runners; never starts a daemon loop.
 */
export async function runWorkerOnce(env = process.env, { fetchImpl = fetch, log = () => {} } = {}) {
  const config = validateWorkerConfig(env);
  const dispatched = await runWorkerCycle(config, fetchImpl);
  log("STINGER one-shot cycle completed; tasks dispatched: " + dispatched + ".");
  return dispatched;
}

async function main() {
  try {
    await runWorkerOnce(process.env, { log: console.log });
  } catch {
    console.error("STINGER one-shot cycle failed. Inspect sanitized runner diagnostics; no automatic replay was attempted.");
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
