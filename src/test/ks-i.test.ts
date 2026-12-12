import { describe, expect, it } from "vitest";
import { aggregateOperationalMetrics, buildIntelligenceReport, detectOperationalBottlenecks, summarizeLatencyDistribution } from "../lib/specialists/ks-i";

const event = (overrides: Partial<{
  id: string; component: string; operation: string; durationMs: number;
  success: boolean; occurredAt: string;
}> = {}) => ({
  id: "event-1",
  component: "stinger",
  operation: "build",
  durationMs: 100,
  success: true,
  occurredAt: "2026-12-10T00:00:00Z",
  ...overrides,
});

describe("KS-I", () => {
  it("aggregates explicit events deterministically", () => {
    const events = [
      event(),
      event({ id: "event-2", durationMs: 300, success: false, occurredAt: "2026-12-10T00:01:00Z" }),
    ];
    expect(aggregateOperationalMetrics(events)).toMatchObject({
      eventCount: 2, successCount: 1, failureCount: 1, averageDurationMs: 200,
    });
    expect(buildIntelligenceReport(events).predictiveClaims).toEqual([]);
  });

  it("detects bottlenecks and excludes invalid events from calculations", () => {
    const slow = event({ id: "slow", component: "ks-c", operation: "package", durationMs: 9000, success: false });
    expect(detectOperationalBottlenecks([slow])[0].component).toBe("ks-c");
    const invalid = event({ id: "", durationMs: -1 });
    expect(aggregateOperationalMetrics([invalid])).toMatchObject({ eventCount: 0, errors: expect.any(Array) });
  });

  it("rejects duplicate identities and counts each event only once", () => {
    const duplicate = event();
    const result = aggregateOperationalMetrics([duplicate, duplicate]);
    expect(result.eventCount).toBe(1);
    expect(result.errors).toContain("Duplicate event identity: event-1");
  });

  it("rejects invalid runtime field types and identifiers", () => {
    const malformed = event({ success: "yes" as unknown as boolean, component: " " });
    const result = aggregateOperationalMetrics([malformed]);
    expect(result.eventCount).toBe(0);
    expect(result.errors).toContain("Event component is invalid.");
    expect(result.errors).toContain("Event success flag must be boolean.");
  });

  it("rejects extreme durations and oversized timestamps before aggregation", () => {
    const extreme = event({ id: "extreme", durationMs: Number.MAX_VALUE });
    const result = aggregateOperationalMetrics([extreme]);
    expect(result.eventCount).toBe(0);
    expect(result.averageDurationMs).toBe(0);
    expect(result.errors).toContain("Event duration must be a finite non-negative number.");
    const longTimestamp = event({ id: "long-time", occurredAt: "2026-12-10T00:00:00Z" + " ".repeat(50) });
    expect(aggregateOperationalMetrics([longTimestamp]).eventCount).toBe(0);
  });

  it("calculates averages without overflowing near the safe integer limit", () => {
    const maximum = Number.MAX_SAFE_INTEGER;
    const events = [event({ id: "max-a", durationMs: maximum }), event({ id: "max-b", durationMs: maximum })];
    expect(aggregateOperationalMetrics(events).averageDurationMs).toBe(maximum);
    expect(detectOperationalBottlenecks(events)[0]?.averageDurationMs).toBe(maximum);
    expect(summarizeLatencyDistribution(events).overall.averageMs).toBe(maximum);
  });

  it("bounds batches to prevent unbounded aggregation work", () => {
    const batch = Array.from({ length: 10_001 }, (_, index) => event({ id: `event-${index}` }));
    const result = aggregateOperationalMetrics(batch);
    expect(result.eventCount).toBe(10_000);
    expect(result.errors).toContain("Event batch exceeds 10000 entries.");
  });

  it("reports p50 and p95 latency distributions by component and operation", () => {
    const events = Array.from({ length: 20 }, (_, index) => event({
      id: `latency-${index}`,
      component: index < 10 ? "stinger" : "ks-c",
      operation: index % 2 === 0 ? "build" : "analyze",
      durationMs: (index + 1) * 100,
    }));
    const report = summarizeLatencyDistribution(events);
    expect(report.overall).toMatchObject({ eventCount: 20, minMs: 100, maxMs: 2000, p50Ms: 1000, p95Ms: 1900 });
    expect(report.byComponent).toHaveLength(2);
    expect(report.byOperation).toHaveLength(4);
    expect(report.readOnly).toBe(true);
  });

  it("keeps latency distributions bounded and excludes invalid or duplicate events", () => {
    const duplicate = event({ id: "same", durationMs: 10 });
    const result = summarizeLatencyDistribution([
      duplicate, duplicate, event({ id: "invalid", durationMs: Number.MAX_VALUE }),
    ]);
    expect(result.overall).toMatchObject({ eventCount: 1, minMs: 10, maxMs: 10 });
  });
});
