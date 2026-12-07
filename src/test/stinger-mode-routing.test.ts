import { describe, expect, it } from "vitest";
import { resolveStingerMode } from "../lib/stinger-mode-routing";
describe("KSI mode routing", () => {
  it("routes Conversar exclusively to Gemini", () => { expect(resolveStingerMode("Conversar")).toMatchObject({provider:"gemini",activeAgents:["GEMINI"],useGeminiReview:false}); });
  it("routes Analisar exclusively to ChatGPT", () => { expect(resolveStingerMode("Analisar")).toMatchObject({provider:"openai",activeAgents:["CHATGPT"],useGeminiReview:false}); });
  it("enables Gemini review and ChatGPT synthesis in Criar", () => { expect(resolveStingerMode("Criar")).toMatchObject({provider:"openai",activeAgents:["GEMINI","CHATGPT"],useGeminiReview:true}); });
  it("keeps DIABLO exclusive to ChatGPT", () => { expect(resolveStingerMode("DIABLO")).toMatchObject({provider:"openai",activeAgents:["CHATGPT"],reasoningMode:"diablo"}); });
});
