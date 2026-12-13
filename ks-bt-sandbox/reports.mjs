const MAX_REPORT_BYTES = 1024 * 1024;
const MAX_TESTS = 1_000_000;

function count(value) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= MAX_TESTS ? parsed : null;
}

function summary(source, passed, failed, skipped, total) {
  if ([passed, failed, skipped, total].some(value => value === null)) return null;
  if (total < 1 || passed + failed + skipped !== total) return null;
  return Object.freeze({ source, total, passed, failed, skipped, status: failed === 0 ? "passed" : "failed", attested: false });
}

function parseAttributes(source) {
  const attrs = Object.create(null);
  const pattern = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*("[^"]*"|'[^']*')/g;
  let match;
  while ((match = pattern.exec(source))) {
    attrs[match[1]] = match[2].slice(1, -1);
  }
  return attrs;
}

export function parseJunitReport(xml) {
  if (typeof xml !== "string" || Buffer.byteLength(xml, "utf8") > MAX_REPORT_BYTES) return null;
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml)) return null;
  if (!/<(?:testsuites|testsuite)\b/i.test(xml)) return null;

  const cases = [];
  const expression = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase\s*>)/gi;
  let match;
  while ((match = expression.exec(xml))) {
    const body = match[2] ?? "";
    const failed = /<(?:failure|error)\b/i.test(body);
    const skipped = /<skipped\b/i.test(body);
    cases.push(failed ? "failed" : skipped ? "skipped" : "passed");
    if (cases.length > MAX_TESTS) return null;
  }
  if (!cases.length) return null;

  const passed = cases.filter(value => value === "passed").length;
  const failed = cases.filter(value => value === "failed").length;
  const skipped = cases.filter(value => value === "skipped").length;
  const declaredSuites = [...xml.matchAll(/<testsuite\b([^>]*)>/gi)].map(item => parseAttributes(item[1] ?? ""));
  const declaredTotal = declaredSuites.reduce((sum, attrs) => sum + (count(attrs.tests) ?? 0), 0);
  if (declaredTotal > 0 && declaredTotal !== cases.length) return null;
  return summary("junit", passed, failed, skipped, cases.length);
}

export function parseTapReport(output) {
  if (typeof output !== "string" || Buffer.byteLength(output, "utf8") > MAX_REPORT_BYTES) return null;
  const rows = output.split(/\r?\n/);
  const cases = [];
  for (const row of rows) {
    const match = row.trim().match(/^(not\s+)?ok\s+\d+\b(.*)$/i);
    if (!match) continue;
    const directive = (match[2] ?? "").match(/#\s*(SKIP|TODO)\b/i)?.[1]?.toLowerCase();
    cases.push(directive ? "skipped" : match[1] ? "failed" : "passed");
    if (cases.length > MAX_TESTS) return null;
  }
  if (!cases.length) return null;
  return summary(
    "tap",
    cases.filter(value => value === "passed").length,
    cases.filter(value => value === "failed").length,
    cases.filter(value => value === "skipped").length,
    cases.length,
  );
}

export function parseGoTestJsonReport(output) {
  if (typeof output !== "string" || Buffer.byteLength(output, "utf8") > MAX_REPORT_BYTES) return null;
  const cases = new Map();
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let event;
    try { event = JSON.parse(line); } catch { return null; }
    if (!event || typeof event !== "object" || typeof event.Test !== "string") continue;
    if (!["pass", "fail", "skip"].includes(event.Action)) continue;
    cases.set(String(event.Package ?? "") + "::" + event.Test, event.Action === "pass" ? "passed" : event.Action === "fail" ? "failed" : "skipped");
  }
  if (!cases.size) return null;
  return summary(
    "go-test-json",
    [...cases.values()].filter(value => value === "passed").length,
    [...cases.values()].filter(value => value === "failed").length,
    [...cases.values()].filter(value => value === "skipped").length,
    cases.size,
  );
}

export function parseTextTestSummary(output, platform) {
  if (typeof output !== "string" || Buffer.byteLength(output, "utf8") > MAX_REPORT_BYTES) return null;

  if (platform === "python") {
    const match = output.match(/=\s*((?:\d+\s+(?:passed|failed|skipped|error|xfailed|xpassed)(?:,\s*)?)+)\s+in\s+[\d.]+s\s+=/i);
    if (!match) return null;
    const counts = { passed: 0, failed: 0, skipped: 0 };
    for (const item of match[1].matchAll(/(\d+)\s+(passed|failed|skipped|error|xfailed|xpassed)/gi)) {
      const value = count(item[1]);
      if (value === null) return null;
      const kind = item[2].toLowerCase();
      if (kind === "passed" || kind === "xpassed") counts.passed += value;
      else if (kind === "failed" || kind === "error") counts.failed += value;
      else counts.skipped += value;
    }
    return summary("pytest-summary", counts.passed, counts.failed, counts.skipped,
      counts.passed + counts.failed + counts.skipped);
  }

  if (platform === "rust") {
    const match = output.match(/test result:\s+\w+\.\s*(\d+) passed;\s*(\d+) failed;\s*(\d+) ignored;/i);
    if (!match) return null;
    const passed = count(match[1]), failed = count(match[2]), skipped = count(match[3]);
    if ([passed, failed, skipped].some(value => value === null)) return null;
    return summary("cargo-test-summary", passed, failed, skipped, passed + failed + skipped);
  }

  if (platform === "android-gradle") {
    const match = output.match(/(\d+) tests? completed,\s*(\d+) failed/i);
    if (!match) return null;
    const total = count(match[1]), failed = count(match[2]);
    if (total === null || failed === null || failed > total) return null;
    return summary("gradle-test-summary", total - failed, failed, 0, total);
  }

  if (platform === "node") {
    const vitest = output.match(/Tests\s+([^\n]+?)\s*\((\d+)\)/i);
    if (vitest) {
      const total = count(vitest[2]);
      const passed = count(vitest[1].match(/(\d+)\s+passed/i)?.[1] ?? "0");
      const failed = count(vitest[1].match(/(\d+)\s+failed/i)?.[1] ?? "0");
      const skipped = count(vitest[1].match(/(\d+)\s+skipped/i)?.[1] ?? "0");
      if ([total, passed, failed, skipped].some(value => value === null)) return null;
      return summary("vitest-summary", passed, failed, skipped, total);
    }
    const jest = output.match(/Tests:\s*(?:[^\n]*?\b(\d+)\s+failed[^\n]*?,\s*)?(\d+)\s+passed(?:,\s*(\d+)\s+skipped)?(?:,\s*(\d+)\s+total)?/i);
    if (jest) {
      const failed = count(jest[1] ?? "0"), passed = count(jest[2]), skipped = count(jest[3] ?? "0");
      const total = count(jest[4] ?? String(passed + failed + skipped));
      if ([failed, passed, skipped, total].some(value => value === null)) return null;
      return summary("jest-summary", passed, failed, skipped, total);
    }
  }
  return null;
}

/** Returns null when output is not a recognized, internally consistent test report. */
export function parseTestSummary({ platform, stdout = "", stderr = "" }) {
  if (!["node", "python", "go", "rust", "android-gradle"].includes(platform)) return null;
  const output = String(stdout) + "\n" + String(stderr);
  if (Buffer.byteLength(output, "utf8") > MAX_REPORT_BYTES) return null;
  const junit = parseJunitReport(output);
  if (junit) return junit;
  if (platform === "go") return parseGoTestJsonReport(output);
  if (platform === "node") {
    const tap = parseTapReport(output);
    if (tap) return tap;
  }
  return parseTextTestSummary(output, platform);
}
