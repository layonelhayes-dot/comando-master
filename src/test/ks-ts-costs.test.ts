import { describe, expect, it, vi } from "vitest";
import {
  fetchUsdBrlRate,
  summarizeKsiUsage,
  usdMicrosToBrlCents,
  type KsiUsageEvent,
} from "../lib/ks-ts-costs";

const event = (overrides: Partial<KsiUsageEvent> = {}): KsiUsageEvent => ({
  taskId: "task-12345678",
  component: "stinger",
  provider: "chatgpt",
  phase: "independent",
  status: "succeeded",
  durationMs: 1200,
  inputTokens: 1000,
  outputTokens: 500,
  totalTokens: 1500,
  estimatedCostUsdMicros: 2500,
  costStatus: "estimated",
  errorCode: null,
  occurredAt: "2026-12-20T12:00:00.000Z",
  ...overrides,
});

describe("KS-Ts model usage accounting", () => {
  it("aggregates tokens and known USD costs without inventing missing costs", () => {
    const summary = summarizeKsiUsage([
      event(),
      event({
        taskId: "task-22345678",
        provider: "gemini",
        inputTokens: 200,
        outputTokens: 100,
        totalTokens: 300,
        estimatedCostUsdMicros: null,
        costStatus: "unconfigured",
      }),
    ], 5);
    expect(summary).toMatchObject({
      inputTokens: 1200,
      outputTokens: 600,
      totalTokens: 1800,
      estimatedCostUsdMicros: 2500,
      unpricedEvents: 1,
      estimatedCostBrlCents: 1,
    });
  });

  it("returns null BRL totals when the exchange rate is unavailable", () => {
    expect(summarizeKsiUsage([event()], null).estimatedCostBrlCents).toBeNull();
  });

  it("does not display zero BRL when every event lacks a configured price", () => {
    const unpriced = event({ estimatedCostUsdMicros: null, costStatus: "unconfigured" });
    expect(summarizeKsiUsage([unpriced], 5.5).estimatedCostBrlCents).toBeNull();
  });

  it("converts USD micros to BRL cents with integer rounding", () => {
    expect(usdMicrosToBrlCents(1_000_000, 5.5)).toBe(550);
    expect(usdMicrosToBrlCents(10_000, 5.5)).toBe(6);
    expect(() => usdMicrosToBrlCents(-1, 5.5)).toThrow();
    expect(() => usdMicrosToBrlCents(1, 0)).toThrow();
  });

  it("fetches the latest valid Banco Central PTAX sell quote", async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify({
      value: [{ cotacaoVenda: 5.4321, dataHoraCotacao: "2026-12-18 13:00:00.000" }],
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const quote = await fetchUsdBrlRate(fetchImpl, new Date("2026-12-20T12:00:00.000Z"));
    expect(quote).toEqual({ rate: 5.4321, quotedAt: "2026-12-18 13:00:00.000" });
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(String(fetchImpl.mock.calls[0][0])).toContain("olinda.bcb.gov.br");
  });

  it("does not accept malformed or unsuccessful exchange-rate responses", async () => {
    const badResponse = await fetchUsdBrlRate(async () => new Response("not-json", { status: 503 }), new Date("2026-12-20T12:00:00.000Z"));
    expect(badResponse).toBeNull();
    const badRate = await fetchUsdBrlRate(async () => new Response(JSON.stringify({
      value: [{ cotacaoVenda: -2, dataHoraCotacao: "invalid" }],
    }), { status: 200 }), new Date("2026-12-20T12:00:00.000Z"));
    expect(badRate).toBeNull();
  });
});
