import { describe, expect, it } from "vitest";
import { invokeSpecialistThroughRuntime } from "../lib/specialists/runtime";
import { correlatePhantomDetections, type PhantomDetectionSignal } from "../lib/specialists/ks-p-correlation";

const digest = (value: string) => value.padEnd(64, "0").slice(0, 64);
const events: PhantomDetectionSignal[] = [
  { id: "event-001", assetId: "asset-api-001", ruleId: "auth-anomaly", ruleVersion: "1.0.0", severity: "high", confidence: 0.8, detectedAt: "2026-12-12T10:00:00.000Z", signalDigest: digest("a") },
  { id: "event-002", assetId: "asset-api-001", ruleId: "api-burst", ruleVersion: "1.2.0", severity: "medium", confidence: 0.7, detectedAt: "2026-12-12T10:02:00.000Z", signalDigest: digest("b") },
  { id: "event-003", assetId: "asset-api-001", ruleId: "api-burst", ruleVersion: "1.2.0", severity: "medium", confidence: 0.7, detectedAt: "2026-12-12T10:02:00.000Z", signalDigest: digest("b") },
  { id: "event-004", assetId: "asset-web-001", ruleId: "integrity-drift", ruleVersion: "2.0.0", severity: "critical", confidence: 0.95, detectedAt: "2026-12-12T10:03:00.000Z", signalDigest: digest("c") },
];

describe("KS-P detection correlation", () => {
  it("deduplicates repeated signals and creates per-asset timelines", () => {
    const result = correlatePhantomDetections({ events });
    expect(result.sourceEventCount).toBe(4);
    expect(result.uniqueEventCount).toBe(3);
    expect(result.duplicateCount).toBe(1);
    expect(result.incidentCount).toBe(2);
    const api = result.incidents.find((incident) => incident.assetId === "asset-api-001");
    expect(api?.eventCount).toBe(2);
    expect(api?.priority).toBe("high");
    expect(api?.confidence).toBe(0.8);
    expect(api?.causalRelationshipConfirmed).toBe(false);
  });

  it("keeps signals outside the correlation window in separate incidents", () => {
    const result = correlatePhantomDetections({ events: [events[0], {
      ...events[1], detectedAt: "2026-12-12T10:20:00.000Z", signalDigest: digest("d"),
    }] });
    expect(result.incidentCount).toBe(2);
  });

  it("rejects malformed events, unsafe limits and unknown severity", () => {
    expect(() => correlatePhantomDetections({ events: [{ ...events[0], severity: "unknown" } as unknown as PhantomDetectionSignal] })).toThrow();
    expect(() => correlatePhantomDetections({ events: [{ ...events[0], detectedAt: "2026-02-30T10:00:00.000Z" }] })).toThrow();
    expect(() => correlatePhantomDetections({ events, windowMs: 10 })).toThrow();
    expect(() => correlatePhantomDetections({ events: Array.from({ length: 2_001 }, (_, i) => ({ ...events[0], id: `event-${i}-001` })) })).toThrow();
  });
});

it("runs through the central KS-P runtime and enforces inspect permission", async () => {
  const allowed = await invokeSpecialistThroughRuntime({
    requestId: "correlate-run-001",
    component: "ks-p",
    operation: "correlate-detections",
    input: { events },
    grantedPermissions: ["security:inspect"],
  });
  expect(allowed.ok).toBe(true);
  const denied = await invokeSpecialistThroughRuntime({
    requestId: "correlate-run-002",
    component: "ks-p",
    operation: "correlate-detections",
    input: { events },
    grantedPermissions: [],
  });
  expect(denied.ok).toBe(false);
});
