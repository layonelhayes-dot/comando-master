import test from "node:test";
import assert from "node:assert/strict";
import { isStingerAsyncWorkerEnabled } from "./worker-gate.mjs";

test("worker execution is enabled only by the exact lowercase true value", () => {
  for (const value of [undefined, "", "false", "TRUE", "True", "1", " true "]) {
    assert.equal(isStingerAsyncWorkerEnabled(value), false, String(value));
  }
  assert.equal(isStingerAsyncWorkerEnabled("true"), true);
});
