import test from "node:test";
import assert from "node:assert/strict";
import {
  parseGoTestJsonReport, parseJunitReport, parseTapReport, parseTestSummary, parseTextTestSummary,
} from "./reports.mjs";

test("parses JUnit XML testcase outcomes without trusting suite summary attributes", () => {
  const xml = `<?xml version="1.0"?>
    <testsuites><testsuite tests="3" failures="1" skipped="1">
      <testcase name="ok"/><testcase name="bad"><failure message="failed"/></testcase>
      <testcase name="later"><skipped/></testcase>
    </testsuite></testsuites>`;
  assert.deepEqual(parseJunitReport(xml), {
    source: "junit", total: 3, passed: 1, failed: 1, skipped: 1, status: "failed", attested: false,
  });
});

test("rejects XML external entity declarations, inconsistent counts and empty reports", () => {
  assert.equal(parseJunitReport('<!DOCTYPE tests [<!ENTITY x SYSTEM "file:///etc/passwd">]><testsuite><testcase/></testsuite>'), null);
  assert.equal(parseJunitReport('<testsuite tests="2"><testcase/></testsuite>'), null);
  assert.equal(parseJunitReport("<testsuite tests='0'/>"), null);
  assert.equal(parseJunitReport("x".repeat(1024 * 1024 + 1)), null);
});

test("parses TAP success, failure and skipped directives", () => {
  assert.deepEqual(parseTapReport("TAP version 13\n1..3\nok 1 - one\nnot ok 2 - two\nok 3 - three # SKIP optional"), {
    source: "tap", total: 3, passed: 1, failed: 1, skipped: 1, status: "failed", attested: false,
  });
  assert.equal(parseTapReport("TAP version 13\n1..0"), null);
});

test("parses Go JSON terminal test events once per test identity", () => {
  const output = [
    { Action: "run", Test: "TestA" }, { Action: "output", Test: "TestA", Output: "..." },
    { Action: "pass", Test: "TestA" }, { Action: "fail", Test: "TestB" }, { Action: "skip", Test: "TestC" },
  ].map(JSON.stringify).join("\n");
  assert.deepEqual(parseGoTestJsonReport(output), {
    source: "go-test-json", total: 3, passed: 1, failed: 1, skipped: 1, status: "failed", attested: false,
  });
  const repeatedNames = [
    { Action: "pass", Package: "example/a", Test: "TestSame" },
    { Action: "pass", Package: "example/b", Test: "TestSame" },
    { Action: "output", Package: "example/a", Test: "TestSame" },
  ].map(JSON.stringify).join("\n");
  assert.equal(parseGoTestJsonReport(repeatedNames)?.total, 2);
  assert.equal(parseGoTestJsonReport('{"Action":"pass","Test":"x"}\nnot-json'), null);
});

test("parses pytest, Cargo, Gradle, Vitest and Jest summaries", () => {
  assert.deepEqual(parseTextTestSummary("=== 2 failed, 3 passed, 1 skipped in 0.42s ===", "python"),
    { source: "pytest-summary", total: 6, passed: 3, failed: 2, skipped: 1, status: "failed", attested: false });
  assert.deepEqual(parseTextTestSummary("test result: ok. 4 passed; 0 failed; 1 ignored;", "rust"),
    { source: "cargo-test-summary", total: 5, passed: 4, failed: 0, skipped: 1, status: "passed", attested: false });
  assert.deepEqual(parseTextTestSummary("12 tests completed, 2 failed", "android-gradle"),
    { source: "gradle-test-summary", total: 12, passed: 10, failed: 2, skipped: 0, status: "failed", attested: false });
  assert.deepEqual(parseTextTestSummary("Tests  4 passed (4)", "node"),
    { source: "vitest-summary", total: 4, passed: 4, failed: 0, skipped: 0, status: "passed", attested: false });
  assert.deepEqual(parseTextTestSummary("Tests: 1 failed, 3 passed, 4 total", "node"),
    { source: "jest-summary", total: 4, passed: 3, failed: 1, skipped: 0, status: "failed", attested: false });
});

test("does not invent test counts when command output has no recognized report", () => {
  assert.equal(parseTestSummary({ platform: "node", stdout: "BUILD SUCCESSFUL", stderr: "" }), null);
  assert.equal(parseTestSummary({ platform: "node", stdout: "npm test completed", stderr: "" }), null);
  assert.equal(parseTestSummary({ platform: "unsupported", stdout: "ok 1", stderr: "" }), null);
});
