/**
 * Small in-process event bus shared by KSI modules and KSI-created applications.
 * Events are process-local; durable/offline delivery belongs to the outbox layer.
 */
export type KsiEventListener<T = unknown> = (payload: T) => void;
export type KsiEventError = { event: string; error: Error };

const listeners = new Map<string, Set<KsiEventListener<unknown>>>();
const MAX_LISTENERS_PER_EVENT = 100;

function validateEventName(event: string): void {
  if (typeof event !== "string" || !/^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)*$/.test(event) || event.length > 120) {
    throw new Error("Invalid KSI event name.");
  }
}

/** Subscribe to an event. The returned function removes this exact listener. */
export function onKsiEvent<T>(event: string, listener: KsiEventListener<T>): () => void {
  validateEventName(event);
  if (typeof listener !== "function") throw new Error("KSI event listener must be a function.");
  let bucket = listeners.get(event);
  if (!bucket) {
    bucket = new Set();
    listeners.set(event, bucket);
  }
  if (bucket.size >= MAX_LISTENERS_PER_EVENT && !bucket.has(listener as KsiEventListener<unknown>)) {
    throw new Error(`KSI event listener limit reached: ${event}`);
  }
  bucket.add(listener as KsiEventListener<unknown>);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    bucket?.delete(listener as KsiEventListener<unknown>);
    if (bucket?.size === 0) listeners.delete(event);
  };
}

/**
 * Emit synchronously to a snapshot of listeners.
 * A failing listener does not prevent other subscribers from receiving the event.
 */
export function emitKsiEvent<T>(event: string, payload: T): readonly KsiEventError[] {
  validateEventName(event);
  const bucket = listeners.get(event);
  if (!bucket?.size) return [];
  const errors: KsiEventError[] = [];
  for (const listener of [...bucket]) {
    try {
      listener(payload);
    } catch (cause) {
      errors.push({
        event,
        error: cause instanceof Error ? cause : new Error("KSI event listener failed."),
      });
    }
  }
  return errors;
}

/** Remove all listeners for an event, or all listeners when no event is supplied. */
export function clearKsiEvents(event?: string): void {
  if (event !== undefined) {
    validateEventName(event);
    listeners.delete(event);
    return;
  }
  listeners.clear();
}

/** Read-only listener count, intended for diagnostics and tests. */
export function getKsiEventListenerCount(event: string): number {
  validateEventName(event);
  return listeners.get(event)?.size ?? 0;
}
