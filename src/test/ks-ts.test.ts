import { describe, expect, it } from "vitest";
import { createTreasuryEntry, evaluateBudgetThreshold, summarizeTreasury } from "../lib/specialists/ks-ts";

describe("KS-Ts", () => {
  it("uses exact integer cents for revenue and expenses", () => {
    const entries = [createTreasuryEntry({id:"1",kind:"revenue",amountCents:1099,currency:"BRL",occurredAt:"2026-12-01"}),createTreasuryEntry({id:"2",kind:"expense",amountCents:299,currency:"BRL",occurredAt:"2026-12-02"})];
    expect(summarizeTreasury(entries)).toMatchObject({revenueCents:1099,expenseCents:299,balanceCents:800,currency:"BRL"});
  });
  it("rejects invalid amounts and mixed currencies", () => {
    expect(()=>createTreasuryEntry({id:"x",kind:"expense",amountCents:1.5,currency:"BRL",occurredAt:"2026-12-01"})).toThrow();
    expect(summarizeTreasury([{id:"1",kind:"revenue",amountCents:100,currency:"BRL",occurredAt:"2026-12-01"},{id:"2",kind:"expense",amountCents:10,currency:"USD",occurredAt:"2026-12-02"}]).errors.length).toBeGreaterThan(0);
  });
  it("evaluates budget thresholds without moving money", () => {
    expect(evaluateBudgetThreshold({spentCents:900,limitCents:1000,warningPercent:80})).toMatchObject({status:"warning",remainingCents:100});
  });
});