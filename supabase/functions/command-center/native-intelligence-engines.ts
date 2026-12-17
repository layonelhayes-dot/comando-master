import {
  buildNemotronPayload,
  consumeNemotronStream,
  NEMOTRON_CHAT_COMPLETIONS_URL,
  NEMOTRON_MODEL,
} from "./nemotron-provider.ts";
import { ProviderOutcomeUncertainError } from "./native-intelligence.ts";
import type {
  EngineRequest,
  EngineResponse,
  IntelligenceEngine,
  IntelligenceEngineId,
} from "./native-intelligence.ts";

const OPENAI_MODEL = "gpt-4.1";
const MAX_INPUT_CHARS = 40_000;
const MAX_OUTPUT_TOKENS = 4_000;
const REQUEST_TIMEOUT_MS = 90_000;

async function fetchBounded(fetchImpl: FetchLike, input: RequestInfo | URL, init: RequestInit): Promise<Response> {
  try {
    return await fetchImpl(input, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch {
    throw new ProviderOutcomeUncertainError(
      "A conexão com o motor foi interrompida após o envio; fallback automático bloqueado para evitar chamada duplicada.",
    );
  }
}

type FetchLike = typeof fetch;

function validateRequest(input: EngineRequest, maxTokens: number): void {
  if (!input || typeof input.systemInstruction !== "string" || !input.systemInstruction.trim()
    || typeof input.prompt !== "string" || !input.prompt.trim()
    || input.systemInstruction.length + input.prompt.length > MAX_INPUT_CHARS
    || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_OUTPUT_TOKENS) {
    throw new Error("Solicitação excede os limites permitidos para o motor KSI.");
  }
}

function tokenCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

export function createOpenAIIntelligenceEngine(
  apiKey: string,
  options: { fetchImpl?: FetchLike; maxOutputTokens?: number } = {},
): IntelligenceEngine {
  const key = typeof apiKey === "string" ? apiKey.trim() : "";
  if (!key) throw new Error("A credencial OpenAI não está disponível.");
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxTokens = options.maxOutputTokens ?? 2_400;
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_OUTPUT_TOKENS) {
    throw new Error("Limite de saída OpenAI inválido.");
  }

  return Object.freeze({
    id: "openai" as const,
    async generate(input: EngineRequest): Promise<EngineResponse> {
      validateRequest(input, maxTokens);
      const response = await fetchBounded(fetchImpl, "https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: OPENAI_MODEL,
          temperature: 0.2,
          max_tokens: maxTokens,
          messages: [
            { role: "system", content: input.systemInstruction },
            { role: "user", content: input.prompt },
          ],
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        if ([408, 409, 425].includes(response.status) || response.status >= 500) {
          throw new ProviderOutcomeUncertainError(
            "OpenAI retornou HTTP " + response.status + " após o envio; fallback automático bloqueado.",
          );
        }
        await response.text();
        throw new Error("OpenAI recusou a solicitação do agente KSI (HTTP " + response.status + ").");
      }
      let data: {
        choices?: Array<{ message?: { content?: unknown } }>;
        usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
      };
      try {
        data = await response.json() as typeof data;
      } catch {
        throw new ProviderOutcomeUncertainError("OpenAI aceitou a chamada, mas a resposta não pôde ser interpretada; fallback bloqueado.");
      }
      const text = data.choices?.[0]?.message?.content;
      if (typeof text !== "string" || !text.trim()) {
        throw new ProviderOutcomeUncertainError("OpenAI aceitou a chamada, mas retornou resposta vazia; fallback bloqueado.");
      }
      return {
        text: text.slice(0, 20_000),
        engine: "openai",
        model: OPENAI_MODEL,
        ...(tokenCount(data.usage?.prompt_tokens) !== undefined ? { inputTokens: tokenCount(data.usage?.prompt_tokens) } : {}),
        ...(tokenCount(data.usage?.completion_tokens) !== undefined ? { outputTokens: tokenCount(data.usage?.completion_tokens) } : {}),
      };
    },
  });
}

export function createNemotronIntelligenceEngine(
  apiKey: string,
  options: { fetchImpl?: FetchLike; maxOutputTokens?: number } = {},
): IntelligenceEngine {
  const key = typeof apiKey === "string" ? apiKey.trim() : "";
  if (!key) throw new Error("A credencial NVIDIA Nemotron não está disponível.");
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxTokens = options.maxOutputTokens ?? 2_400;
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_OUTPUT_TOKENS) {
    throw new Error("Limite de saída Nemotron inválido.");
  }

  return Object.freeze({
    id: "nemotron" as const,
    async generate(input: EngineRequest): Promise<EngineResponse> {
      validateRequest(input, maxTokens);
      const payload = buildNemotronPayload([
        { role: "system", content: input.systemInstruction },
        { role: "user", content: input.prompt },
      ], { maxTokens });
      const response = await fetchBounded(fetchImpl, NEMOTRON_CHAT_COMPLETIONS_URL, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        if ([408, 409, 425].includes(response.status) || response.status >= 500) {
          throw new ProviderOutcomeUncertainError(
            "NVIDIA Nemotron retornou HTTP " + response.status + " após o envio; fallback automático bloqueado.",
          );
        }
        await response.text();
        throw new Error("NVIDIA Nemotron recusou a solicitação do agente KSI (HTTP " + response.status + ").");
      }
      if (!response.body) {
        throw new ProviderOutcomeUncertainError("Nemotron aceitou a chamada, mas o fluxo de resposta foi perdido; fallback bloqueado.");
      }
      let result: Awaited<ReturnType<typeof consumeNemotronStream>>;
      try {
        result = await consumeNemotronStream(response.body);
      } catch {
        throw new ProviderOutcomeUncertainError("O fluxo Nemotron foi interrompido após o envio; fallback automático bloqueado.");
      }
      if (!result.content) {
        throw new ProviderOutcomeUncertainError("Nemotron aceitou a chamada, mas retornou conteúdo vazio; fallback bloqueado.");
      }
      return {
        text: result.content.slice(0, 20_000),
        engine: "nemotron",
        model: NEMOTRON_MODEL,
        ...(result.usage ? { inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens } : {}),
      };
    },
  });
}

export function createNativeIntelligenceEngines(
  credentials: Partial<Record<IntelligenceEngineId, string>>,
  options: {
    openai?: { fetchImpl?: FetchLike; maxOutputTokens?: number };
    nemotron?: { fetchImpl?: FetchLike; maxOutputTokens?: number };
  } = {},
): Partial<Record<IntelligenceEngineId, IntelligenceEngine>> {
  const engines: Partial<Record<IntelligenceEngineId, IntelligenceEngine>> = {};
  if (credentials.openai) engines.openai = createOpenAIIntelligenceEngine(credentials.openai, options.openai);
  if (credentials.nemotron) engines.nemotron = createNemotronIntelligenceEngine(credentials.nemotron, options.nemotron);
  return engines;
}
