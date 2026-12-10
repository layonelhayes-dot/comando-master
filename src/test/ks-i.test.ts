import { describe, expect, it } from "vitest";
import { aggregateOperationalMetrics, buildIntelligenceReport, detectOperationalBottlenecks } from "../lib/specialists/ks-i";

describe("KS-I", () => {
  it("aggregates explicit events deterministically", () => {
    const events = [{id:"1",component:"stinger",operation:"build",durationMs:100,success:true,occurredAt:"2026-12-10T00:00:00Z"},{id:"2",component:"stinger",operation:"build",durationMs:300,success:false,occurredAt:"2026-12-10T00:01:00Z"}];
    expect(aggregateOperationalMetrics(events)).toMatchObject({eventCount:2,successCount:1,failureCount:1,averageDurationMs:200});
    expect(buildIntelligenceReport(events).predictiveClaims).toEqual([]);
  });
  it("detects bottlenecks and ignores malformed events", () => {
    const events = [{id:"1",component:"ks-c",operation:"package",durationMs:9000,success:false,occurredAt:"2026-12-10T00:00:00Z"}];
    expect(detectOperationalBottlenecks(events)[0].component).toBe("ks-c");
    expect(aggregateOperationalMetrics([{...events[0],durationMs:-1}]).errors.length).toBeGreaterThan(0);
  });
});