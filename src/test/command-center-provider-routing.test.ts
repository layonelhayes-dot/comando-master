import { describe, expect, it, vi } from "vitest";
import { runWithProviderFallback } from "../../supabase/functions/command-center/provider-routing";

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

  it("uses the fallback provider when the primary fails transiently", async () => {
    const primary = vi.fn().mockRejectedValue(new Error("HTTP 503 temporary upstream failure"));
    const fallback = vi.fn().mockResolvedValue("resposta auxiliar");
    const onFallback = vi.fn();

    await expect(runWithProviderFallback(primary, fallback, onFallback)).resolves.toBe("resposta auxiliar");
    expect(fallback).toHaveBeenCalledOnce();
    expect(onFallback).toHaveBeenCalledOnce();
  });

  it("does not hide permanent authentication or validation failures with a fallback", async () => {
    const primary = vi.fn().mockRejectedValue(new Error("HTTP 401 invalid API key"));
    const fallback = vi.fn().mockResolvedValue("resposta auxiliar");
    await expect(runWithProviderFallback(primary, fallback)).rejects.toThrow("HTTP 401");
    expect(fallback).not.toHaveBeenCalled();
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

  it("fails explicitly when no provider is configured", async () => {
    await expect(runWithProviderFallback(null, null)).rejects.toThrow("Nenhum provedor de IA está disponível");
  });
});
