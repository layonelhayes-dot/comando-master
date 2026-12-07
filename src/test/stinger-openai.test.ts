import { describe, expect, it } from "vitest";
import {
  buildStingerOpenAIRequest,
  extractStingerOpenAIResponse,
  STINGER_OPENAI_CHAT_MODEL,
} from "../lib/stinger-openai";

describe("STINGER OpenAI Responses adapter", () => {
  it("uses GPT-6 Luna with low-latency reasoning and non-persistent responses", () => {
    const request = buildStingerOpenAIRequest({
      system: "system",
      message: "hello",
      maxOutputTokens: 1800,
    });
    expect(STINGER_OPENAI_CHAT_MODEL).toBe("gpt-6-luna");
    expect(request).toMatchObject({
      model: "gpt-6-luna",
      reasoning: { effort: "none" },
      max_output_tokens: 1800,
      store: false,
      input: [
        { role: "system", content: "system" },
        { role: "user", content: "hello" },
      ],
    });
  });

  it("bounds requested output token counts", () => {
    expect(buildStingerOpenAIRequest({ system: "s", message: "m", maxOutputTokens: 90000 }).max_output_tokens).toBe(8192);
    expect(buildStingerOpenAIRequest({ system: "s", message: "m", maxOutputTokens: 1 }).max_output_tokens).toBe(128);
  });

  it("requests JSON object output through the Responses text format", () => {
    expect(buildStingerOpenAIRequest({ system: "s", message: "m", jsonMode: true })).toMatchObject({
      text: { format: { type: "json_object" } },
    });
  });

  it("encodes image prompts as Responses input_image parts", () => {
    const request = buildStingerOpenAIRequest({
      system: "vision system",
      message: "Analyze this screenshot",
      imageDataUrl: "data:image/png;base64,AAAA",
      imageDetail: "high",
    });
    expect(request.input).toEqual([
      { role: "system", content: "vision system" },
      {
        role: "user",
        content: [
          { type: "input_text", text: "Analyze this screenshot" },
          { type: "input_image", image_url: "data:image/png;base64,AAAA", detail: "high" },
        ],
      },
    ]);
  });

  it("extracts only output_text and never leaks reasoning items", () => {
    expect(extractStingerOpenAIResponse({
      status: "completed",
      output: [
        { type: "reasoning", content: [{ type: "reasoning_text", text: "must remain hidden" }] },
        { type: "message", content: [{ type: "output_text", text: "Visible answer" }] },
      ],
    })).toBe("Visible answer");
  });

  it("supports output_text shortcut and rejects incomplete or empty responses", () => {
    expect(extractStingerOpenAIResponse({ output_text: "Quick answer" })).toBe("Quick answer");
    expect(() => extractStingerOpenAIResponse({ status: "incomplete" })).toThrow("incomplete");
    expect(() => extractStingerOpenAIResponse({ status: "completed", output: [] })).toThrow("vazia");
  });
});
