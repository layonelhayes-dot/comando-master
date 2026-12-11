import { describe, expect, it } from "vitest";
import { createTreasuryEntry, evaluateBudgetThreshold, summarizeTreasury } from "../lib/specialists/ks-ts";

describe("KS-Ts", () => {
  it("uses exact integer cents for revenue and expenses", () => {
    const entries = [
      createTreasuryEntry({ id: "1", kind: "revenue", amountCents: 1099, currency: "BRL", occurredAt: "2026-12-01" }),
      createTreasuryEntry({ id: "2", kind: "expense", amountCents: 299, currency: "BRL", occurredAt: "2026-12-02" }),
    ];
    expect(summarizeTreasury(entries)).toMatchObject({ revenueCents: 1099, expenseCents: 299, balanceCents: 800, currency: "BRL" });
  });

  it("rejects invalid amounts and mixed currencies", () => {
    expect(() => createTreasuryEntry({ id: "x", kind: "expense", amountCents: 1.5, currency: "BRL", occurredAt: "2026-12-01" })).toThrow();
    expect(summarizeTreasury([
      { id: "1", kind: "revenue", amountCents: 100, currency: "BRL", occurredAt: "2026-12-01" },
      { id: "2", kind: "expense", amountCents: 10, currency: "USD", occurredAt: "2026-12-02" },
    ]).errors.length).toBeGreaterThan(0);
  });

  it("does not combine currencies without an explicit exchange rate", () => {
    expect(summarizeTreasury([
      { id: "brl", kind: "revenue", amountCents: 100, currency: "BRL", occurredAt: "2026-12-01" },
      { id: "usd", kind: "revenue", amountCents: 100, currency: "USD", occurredAt: "2026-12-01" },
    ])).toMatchObject({ currency: "MIXED", revenueCents: 0, expenseCents: 0, balanceCents: 0 });
  });


  it("preserves independent totals per currency without converting or mixing them", () => {
    const summary = summarizeTreasury([
      { id: "brl-in", kind: "revenue", amountCents: 1500, currency: "BRL", occurredAt: "2026-12-01" },
      { id: "brl-out", kind: "expense", amountCents: 400, currency: "BRL", occurredAt: "2026-12-02" },
      { id: "usd-in", kind: "revenue", amountCents: 250, currency: "USD", occurredAt: "2026-12-01" },
      { id: "usd-out", kind: "expense", amountCents: 50, currency: "USD", occurredAt: "2026-12-02" },
    ]);
    expect(summary).toMatchObject({
      currency: "MIXED",
      revenueCents: 0,
      expenseCents: 0,
      balanceCents: 0,
      byCurrency: [
        { currency: "BRL", revenueCents: 1500, expenseCents: 400, balanceCents: 1100 },
        { currency: "USD", revenueCents: 250, expenseCents: 50, balanceCents: 200 },
      ],
    });
  });

  it("rejects malformed and duplicate entries and bounds batches", () => {
    expect(summarizeTreasury([null as never]).entryCount).toBe(0);
    const duplicate = { id: "same", kind: "revenue" as const, amountCents: 10, currency: "BRL", occurredAt: "2026-12-01" };
    expect(summarizeTreasury([duplicate, duplicate])).toMatchObject({ entryCount: 1 });
    const oversized = Array.from({ length: 10_001 }, (_, i) => ({
      id: String(i), kind: "revenue" as const, amountCents: 1, currency: "BRL", occurredAt: "2026-12-01",
    }));
    expect(summarizeTreasury(oversized).errors).toContain("Treasury batch exceeds 10000 entries.");
  });

  it("accepts only real ISO calendar dates and timestamps", () => {
    expect(() => createTreasuryEntry({ id: "bad-date", kind: "expense", amountCents: 1, currency: "BRL", occurredAt: "2026-02-31" })).toThrow(/date/i);
    expect(() => createTreasuryEntry({ id: "bad-time", kind: "expense", amountCents: 1, currency: "BRL", occurredAt: "2026-12-01T25:61:00Z" })).toThrow(/date/i);
    expect(() => createTreasuryEntry({ id: "bad-format", kind: "expense", amountCents: 1, currency: "BRL", occurredAt: "12/01/2026" })).toThrow(/date/i);
    expect(createTreasuryEntry({ id: "valid-time", kind: "expense", amountCents: 1, currency: "BRL", occurredAt: "2026-12-01T10:30:00-03:00" }).occurredAt)
      .toBe("2026-12-01T10:30:00-03:00");
  });

  it("rejects aggregate integer overflow and invalid budget inputs", () => {
    const summary = summarizeTreasury([
      { id: "a", kind: "revenue", amountCents: Number.MAX_SAFE_INTEGER, currency: "BRL", occurredAt: "2026-12-01" },
      { id: "b", kind: "revenue", amountCents: 1, currency: "BRL", occurredAt: "2026-12-01" },
    ]);
    expect(summary.revenueCents).toBe(Number.MAX_SAFE_INTEGER);
    expect(summary.errors.some((error) => error.includes("safe integer range"))).toBe(true);
    expect(() => evaluateBudgetThreshold({ spentCents: -1, limitCents: 100 })).toThrow();
  });

  it("evaluates budget thresholds without moving money or returning Infinity", () => {
    expect(evaluateBudgetThreshold({ spentCents: 900, limitCents: 1000, warningPercent: 80 }))
      .toMatchObject({ status: "warning", remainingCents: 100 });
    expect(evaluateBudgetThreshold({ spentCents: 1, limitCents: 0 }).usagePercent).toBe(100);
    expect(evaluateBudgetThreshold({ spentCents: 0, limitCents: 0 }).status).toBe("ok");
    expect(evaluateBudgetThreshold({ spentCents: 1, limitCents: 0 }).status).toBe("exceeded");
  });
});
