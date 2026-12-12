export type OperationalEvent = Readonly<{
  id: string;
  component: string;
  operation: string;
  durationMs: number;
  success: boolean;
  occurredAt: string;
}>;

const MAX_EVENTS = 10_000;
const MAX_DURATION_MS = Number.MAX_SAFE_INTEGER;
const MAX_TIMESTAMP_LENGTH = 64;
const IDENTIFIER_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;

function validate(events: readonly OperationalEvent[]): string[] {
  if (!Array.isArray(events)) return ["Operational events must be an array."];
  const errors: string[] = [];
  if (events.length > MAX_EVENTS) errors.push(`Event batch exceeds ${MAX_EVENTS} entries.`);
  const ids = new Set<string>();

  for (const event of events.slice(0, MAX_EVENTS)) {
    if (!event || typeof event !== "object") {
      errors.push("Operational event must be an object.");
      continue;
    }
    if (typeof event.id !== "string" || !IDENTIFIER_PATTERN.test(event.id)) {
      errors.push("Event identity is invalid.");
    } else if (ids.has(event.id)) {
      errors.push(`Duplicate event identity: ${event.id}`);
    } else {
      ids.add(event.id);
    }
    if (typeof event.component !== "string" || !IDENTIFIER_PATTERN.test(event.component)) {
      errors.push("Event component is invalid.");
    }
    if (typeof event.operation !== "string" || !IDENTIFIER_PATTERN.test(event.operation)) {
      errors.push("Event operation is invalid.");
    }
    if (typeof event.durationMs !== "number" || !Number.isFinite(event.durationMs) || event.durationMs < 0 || event.durationMs > MAX_DURATION_MS) {
      errors.push("Event duration must be a finite non-negative number.");
    }
    if (typeof event.success !== "boolean") errors.push("Event success flag must be boolean.");
    if (typeof event.occurredAt !== "string" || event.occurredAt.length > MAX_TIMESTAMP_LENGTH || !Number.isFinite(Date.parse(event.occurredAt))) {
      errors.push("Event timestamp is invalid.");
    }
  }
  return errors;
}

function isValidEvent(event: OperationalEvent): boolean {
  return !!event
    && typeof event === "object"
    && typeof event.id === "string" && IDENTIFIER_PATTERN.test(event.id)
    && typeof event.component === "string" && IDENTIFIER_PATTERN.test(event.component)
    && typeof event.operation === "string" && IDENTIFIER_PATTERN.test(event.operation)
    && typeof event.durationMs === "number" && Number.isFinite(event.durationMs) && event.durationMs >= 0 && event.durationMs <= MAX_DURATION_MS
    && typeof event.success === "boolean"
    && typeof event.occurredAt === "string" && event.occurredAt.length <= MAX_TIMESTAMP_LENGTH && Number.isFinite(Date.parse(event.occurredAt));
}

function uniqueValidEvents(events: readonly OperationalEvent[]): OperationalEvent[] {
  if (!Array.isArray(events)) return [];
  const seen = new Set<string>();
  const result: OperationalEvent[] = [];
  for (const event of events.slice(0, MAX_EVENTS)) {
    if (!isValidEvent(event) || seen.has(event.id)) continue;
    seen.add(event.id);
    result.push(event);
  }
  return result;
}

function averageDuration(events: readonly OperationalEvent[]): number {
  let mean = 0;
  for (let index = 0; index < events.length; index += 1) {
    mean += (events[index]!.durationMs - mean) / (index + 1);
  }
  return mean;
}

export function aggregateOperationalMetrics(events: readonly OperationalEvent[]) {
  const errors = validate(events);
  const valid = uniqueValidEvents(events);
  const successCount = valid.filter((event) => event.success).length;
  const failureCount = valid.length - successCount;
  return {
    eventCount: valid.length,
    successCount,
    failureCount,
    successRate: valid.length ? successCount / valid.length : 0,
    averageDurationMs: averageDuration(valid),
    errors,
  };
}

export function detectOperationalBottlenecks(events: readonly OperationalEvent[]) {
  const groups = new Map<string, OperationalEvent[]>();
  for (const event of uniqueValidEvents(events)) {
    const items = groups.get(event.component) ?? [];
    items.push(event);
    groups.set(event.component, items);
  }
  return [...groups].map(([component, items]) => ({
    component,
    eventCount: items.length,
    averageDurationMs: averageDuration(items),
    failureRate: items.filter((event) => !event.success).length / items.length,
  })).filter((item) => item.averageDurationMs >= 5_000 || item.failureRate > 0)
    .sort((a, b) => b.failureRate - a.failureRate || b.averageDurationMs - a.averageDurationMs);
}

export function buildIntelligenceReport(events: readonly OperationalEvent[]) {
  return {
    metrics: aggregateOperationalMetrics(events),
    bottlenecks: detectOperationalBottlenecks(events),
    predictiveClaims: [],
    readOnly: true,
  };
}


function latencyStats(events: readonly OperationalEvent[]) {
  const durations = events.map((event) => event.durationMs).sort((a, b) => a - b);
  if (!durations.length) return { eventCount: 0, minMs: 0, maxMs: 0, averageMs: 0, p50Ms: 0, p95Ms: 0 };
  const percentile = (fraction: number) => durations[Math.max(0, Math.ceil(durations.length * fraction) - 1)] ?? 0;
  return {
    eventCount: durations.length,
    minMs: durations[0] ?? 0,
    maxMs: durations[durations.length - 1] ?? 0,
    averageMs: averageDuration(events),
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
  };
}

/** Reports bounded latency distributions from explicitly supplied operational events. */
export function summarizeLatencyDistribution(events: readonly OperationalEvent[]) {
  const valid = uniqueValidEvents(events);
  const byComponent = new Map<string, OperationalEvent[]>();
  const byOperation = new Map<string, OperationalEvent[]>();
  for (const event of valid) {
    const componentEvents = byComponent.get(event.component) ?? [];
    componentEvents.push(event);
    byComponent.set(event.component, componentEvents);
    const operationKey = `${event.component}/${event.operation}`;
    const operationEvents = byOperation.get(operationKey) ?? [];
    operationEvents.push(event);
    byOperation.set(operationKey, operationEvents);
  }
  return {
    overall: latencyStats(valid),
    byComponent: [...byComponent].sort(([a], [b]) => a.localeCompare(b))
      .map(([component, items]) => ({ component, ...latencyStats(items) })),
    byOperation: [...byOperation].sort(([a], [b]) => a.localeCompare(b))
      .map(([key, items]) => ({ key, ...latencyStats(items) })),
    readOnly: true,
  };
}
