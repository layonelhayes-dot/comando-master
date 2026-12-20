import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runWorkerCycle, validateWorkerConfig } from "./worker.mjs";

/**
 * Executes exactly one bounded queue scan.
 * Intended for manually approved or scheduled runners; never starts a daemon loop.
 */
export async function runWorkerOnce(env = process.env, { fetchImpl = fetch, log = () => {}, shouldStop = () => false } = {}) {
  const config = validateWorkerConfig(env);
  // A scheduled GitHub Actions invocation has a five-minute ceiling and each
  // Command Center dispatch may take up to four minutes. Process one candidate
  // per invocation so a sequential batch cannot be killed mid-task.
  const dispatched = await runWorkerCycle(config, fetchImpl, shouldStop, 1);
  log("STINGER one-shot cycle completed; tasks dispatched: " + dispatched + ".");
  return dispatched;
}

async function main() {
  let stopping = false;
  const stop = signal => {
    if (!stopping) console.log("Received " + signal + "; the one-shot runner will finish any task it has already claimed.");
    stopping = true;
  };
  process.once("SIGTERM", () => stop("SIGTERM"));
  process.once("SIGINT", () => stop("SIGINT"));
  try {
    await runWorkerOnce(process.env, { log: console.log, shouldStop: () => stopping });
  } catch {
    console.error("STINGER one-shot cycle failed. Inspect sanitized runner diagnostics; no automatic replay was attempted.");
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
