import { describe, expect, it, vi } from "vitest";
import { runWithProviderFallback, runStingerProviderChain } from "../../supabase/functions/command-center/provider-routing";

describe("STINGER primary and fallback provider routing", () => {
  it("uses the primary provider when it succeeds", async () => {
    const primary = vi.fn().mockResolvedValue("resposta principal");
    const fallback = vi.fn().mockResolvedValue("resposta auxiliar");
    const onFallback = vi.fn();

    await expect(runWithProviderFallback(primary, fallback, onFallback)).resolves.toBe("resposta principal");
    expect(primary).toHaveBeenCalledOnce();
    expect(fallback).not.toHaveBeenCalled();
    expect(onFallback).not.toHaveBeenCalled();
  });

  it("uses the fallback provider when the primary fails", async () => {
    const primary = vi.fn().mockRejectedValue(new Error("primary unavailable"));
    const fallback = vi.fn().mockResolvedValue("resposta auxiliar");
    const onFallback = vi.fn();

    await expect(runWithProviderFallback(primary, fallback, onFallback)).resolves.toBe("resposta auxiliar");
    expect(fallback).toHaveBeenCalledOnce();
    expect(onFallback).toHaveBeenCalledOnce();
  });

  it("uses the fallback when the primary is not configured", async () => {
    const fallback = vi.fn().mockResolvedValue("resposta auxiliar");

    await expect(runWithProviderFallback(null, fallback)).resolves.toBe("resposta auxiliar");
    expect(fallback).toHaveBeenCalledOnce();
  });

  it("preserves the primary error when no fallback is available", async () => {
    const primary = vi.fn().mockRejectedValue(new Error("primary unavailable"));

    await expect(runWithProviderFallback(primary, null)).rejects.toThrow("primary unavailable");
  });

  it("supports a third provider when both OpenAI and Gemini are unavailable", async () => {
    const openai = vi.fn().mockRejectedValue(new Error("OpenAI unavailable"));
    const gemini = vi.fn().mockRejectedValue(new Error("Gemini unavailable"));
    const nemotron = vi.fn().mockResolvedValue("resposta Nemotron");
    const primaryChain = () => runWithProviderFallback(openai, gemini);

    await expect(runWithProviderFallback(primaryChain, nemotron)).resolves.toBe("resposta Nemotron");
    expect(openai).toHaveBeenCalledOnce();
    expect(gemini).toHaveBeenCalledOnce();
    expect(nemotron).toHaveBeenCalledOnce();
  });

  it("routes engineering requests through OpenAI, then Gemini, then Nemotron", async () => {
    const openai = vi.fn().mockResolvedValue("OpenAI");
    const gemini = vi.fn().mockResolvedValue("Gemini");
    const nemotron = vi.fn().mockResolvedValue("Nemotron");
    const onFallback = vi.fn();

    await expect(runStingerProviderChain({ openai, gemini, nemotron }, onFallback)).resolves.toBe("OpenAI");
    expect(openai).toHaveBeenCalledOnce();
    expect(gemini).not.toHaveBeenCalled();
    expect(nemotron).not.toHaveBeenCalled();
    expect(onFallback).not.toHaveBeenCalled();
  });

  it("falls back to Gemini and then Nemotron only when earlier providers fail", async () => {
    const openai = vi.fn().mockRejectedValue(new Error("OpenAI unavailable"));
    const gemini = vi.fn().mockRejectedValue(new Error("Gemini unavailable"));
    const nemotron = vi.fn().mockResolvedValue("Nemotron");
    const onFallback = vi.fn();

    await expect(runStingerProviderChain({ openai, gemini, nemotron }, onFallback)).resolves.toBe("Nemotron");
    expect(openai).toHaveBeenCalledOnce();
    expect(gemini).toHaveBeenCalledOnce();
    expect(nemotron).toHaveBeenCalledOnce();
    expect(onFallback).toHaveBeenNthCalledWith(1, "gemini");
    expect(onFallback).toHaveBeenNthCalledWith(2, "nemotron");
  });

  it("does not recurse or call unconfigured providers", async () => {
    const gemini = vi.fn().mockResolvedValue("Gemini");
    const nemotron = vi.fn().mockResolvedValue("Nemotron");
    await expect(runStingerProviderChain({ openai: null, gemini, nemotron })).resolves.toBe("Gemini");
    expect(gemini).toHaveBeenCalledOnce();
    expect(nemotron).not.toHaveBeenCalled();
  });

  it("fails explicitly when no provider is configured", async () => {
    await expect(runWithProviderFallback(null, null)).rejects.toThrow("Nenhum provedor de IA está disponível");
  });
});
