import { afterEach, describe, expect, it, vi } from "vitest";
import { clearKsiEvents, emitKsiEvent, getKsiEventListenerCount, onKsiEvent } from "../lib/ksi-c/events";

afterEach(() => clearKsiEvents());

describe("KSIC event bus", () => {
  it("delivers typed payloads to subscribers and returns an unsubscribe function", () => {
    const listener = vi.fn();
    const unsubscribe = onKsiEvent<{ id: string }>("app.record.created", listener);
    expect(emitKsiEvent("app.record.created", { id: "r-1" })).toEqual([]);
    expect(listener).toHaveBeenCalledWith({ id: "r-1" });
    expect(getKsiEventListenerCount("app.record.created")).toBe(1);
    unsubscribe();
    unsubscribe();
    expect(getKsiEventListenerCount("app.record.created")).toBe(0);
  });

  it("isolates listener failures so remaining subscribers still receive events", () => {
    const first = vi.fn(() => { throw new Error("listener failure"); });
    const second = vi.fn();
    onKsiEvent("runtime.ready", first);
    onKsiEvent("runtime.ready", second);
    const errors = emitKsiEvent("runtime.ready", { version: "1.0.0" });
    expect(errors).toHaveLength(1);
    expect(errors[0].error.message).toBe("listener failure");
    expect(second).toHaveBeenCalledOnce();
  });

  it("validates event names and caps listeners", () => {
    expect(() => onKsiEvent("../unsafe", vi.fn())).toThrow("Invalid KSI event name");
    for (let index = 0; index < 100; index++) onKsiEvent("bounded.event", vi.fn());
    expect(() => onKsiEvent("bounded.event", vi.fn())).toThrow("listener limit");
  });

  it("supports clearing one event or the complete event bus", () => {
    onKsiEvent("app.open", vi.fn());
    onKsiEvent("app.close", vi.fn());
    clearKsiEvents("app.open");
    expect(getKsiEventListenerCount("app.open")).toBe(0);
    expect(getKsiEventListenerCount("app.close")).toBe(1);
    clearKsiEvents();
    expect(getKsiEventListenerCount("app.close")).toBe(0);
  });
});
