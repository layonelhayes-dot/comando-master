import { describe, expect, it } from "vitest";
import { detectStingerCredentialNeed, isStingerPluginConnected, STINGER_PLUGIN_CATALOG, STINGER_PROVIDER_SETUP } from "../lib/stinger-plugin-registry";

describe("STINGER plugin registry", () => {
  it("marks implemented plugins connected only when their credential provider exists", () => {
    const github = STINGER_PLUGIN_CATALOG.find(plugin => plugin.id === "github")!;
    expect(isStingerPluginConnected(github, ["github"])).toBe(true);
    expect(isStingerPluginConnected(github, ["openai"])).toBe(false);
  });

  it("marks Vercel and Render connected when their API credentials are present", () => {
    const vercel = STINGER_PLUGIN_CATALOG.find(plugin => plugin.id === "vercel")!;
    const render = STINGER_PLUGIN_CATALOG.find(plugin => plugin.id === "render")!;
    expect(isStingerPluginConnected(vercel, ["vercel"])).toBe(true);
    expect(isStingerPluginConnected(render, ["render"])).toBe(true);
  });

  it("shares OpenAI availability with image generation", () => {
    const images = STINGER_PLUGIN_CATALOG.find(plugin => plugin.id === "image-generation")!;
    expect(isStingerPluginConnected(images, ["openai"])).toBe(true);
  });
  it("detects missing-provider needs from natural task requests", () => {
    expect(detectStingerCredentialNeed("Pesquise na internet os preços atuais")).toBe("tavily");
    expect(detectStingerCredentialNeed("Liste meus projetos da Vercel")).toBe("vercel");
    expect(detectStingerCredentialNeed("Liste meus serviços do Render")).toBe("render");
    expect(detectStingerCredentialNeed("Crie uma imagem institucional")).toBe("openai");
    expect(detectStingerCredentialNeed("Faça uma arte para a KSI")).toBe("openai");
    expect(detectStingerCredentialNeed("Desenhe uma ilustração para a página inicial")).toBe("openai");
    expect(detectStingerCredentialNeed("Gere uma foto de produto")).toBe("openai");
    expect(detectStingerCredentialNeed("Abra meu repositório no GitHub")).toBe("github");
    expect(detectStingerCredentialNeed("Pesquise no meu repositório do GitHub")).toBe("github");
    expect(detectStingerCredentialNeed("Configure a integração do Supabase")).toBe("supabase");
    expect(detectStingerCredentialNeed("Me explique o que é Supabase")).toBe(null);
    expect(detectStingerCredentialNeed("Pesquise na web sobre Gemini")).toBe("tavily");
    expect(detectStingerCredentialNeed("Use o Gemini para revisar este texto")).toBe("gemini");
    expect(detectStingerCredentialNeed("Use o Claude para revisar este código")).toBe("anthropic");
    expect(detectStingerCredentialNeed("Use o DeepSeek para analisar este código")).toBe("deepseek");
    expect(detectStingerCredentialNeed("Use o Grok para analisar este texto")).toBe("xai");
    expect(detectStingerCredentialNeed("Use o Claude para revisar este código")).toBe("anthropic");
    expect(detectStingerCredentialNeed("Use o DeepSeek para analisar este código")).toBe("deepseek");
    expect(detectStingerCredentialNeed("Use o Grok para analisar este texto")).toBe("xai");
    expect(detectStingerCredentialNeed("Abra https://example.com e leia a página")).toBe("browserless");
    expect(detectStingerCredentialNeed("Faça upload deste arquivo em https://example.com/form")).toBe("browserless");
    expect(detectStingerCredentialNeed("Baixe o relatório em https://example.com")).toBe("browserless");
    expect(detectStingerCredentialNeed("Me ajude com uma tarefa comum")).toBe(null);
  });

  it("provides direct setup destinations for every supported provider", () => {
    for (const provider of ["openai","gemini","anthropic","deepseek","xai","github","supabase","tavily","vercel","render","browserless"] as const) {
      expect(STINGER_PROVIDER_SETUP[provider].url.startsWith("https://")).toBe(true);
      expect(STINGER_PROVIDER_SETUP[provider].pasteFormat.length).toBeGreaterThan(10);
    }
  });
});
