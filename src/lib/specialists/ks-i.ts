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

function isValidTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || value.length > MAX_TIMESTAMP_LENGTH) return false;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
  const datePart = value.slice(0, 10);
  const date = new Date(datePart + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === datePart
    && Number.isFinite(Date.parse(value));
}

function averageDuration(events: readonly OperationalEvent[]): number {
  let average = 0;
  let count = 0;
  for (const event of events) {
    count += 1;
    average += (event.durationMs - average) / count;
  }
  return average;
}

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
    if (!isValidTimestamp(event.occurredAt)) {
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
    && isValidTimestamp(event.occurredAt);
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
    averageDurationMs: valid.length ? averageDuration(valid) : 0,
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
