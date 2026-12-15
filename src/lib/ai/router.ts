import type { ToolDefinition } from "./tools";

export interface InternalToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  thoughtSignature?: string;
}

export type InternalMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: InternalToolCall[] }
  | { role: "tool"; toolCallId: string; toolName: string; content: string };

export interface ModelTurnResult {
  text: string;
  toolCalls: InternalToolCall[];
  provider: string;
}

export class AIServiceUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AIServiceUnavailableError";
  }
}

interface ProviderConfig {
  id: "gemini" | "groq" | "openrouter";
  label: string;
  apiKey: string;
  models: string[];
}

function dedupe(items: string[]): string[] {
  return Array.from(new Set(items.map((s) => s.trim()).filter(Boolean)));
}

export function getConfiguredProviders(): ProviderConfig[] {
  const providers: ProviderConfig[] = [];

  if (process.env.GEMINI_API_KEY?.trim()) {
    const envModel = (process.env.GEMINI_MODEL || "").trim();
    providers.push({
      id: "gemini",
      label: "Google Gemini",
      apiKey: process.env.GEMINI_API_KEY.trim(),
      models: dedupe([
        envModel,
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash",
        "gemini-3.1-flash-lite",
        "gemini-flash-latest",
      ]),
    });
  }

  if (process.env.GROQ_API_KEY?.trim()) {
    const envModel = (process.env.GROQ_MODEL || "").trim();
    providers.push({
      id: "groq",
      label: "Groq",
      apiKey: process.env.GROQ_API_KEY.trim(),
      models: dedupe([envModel, "llama-3.3-70b-versatile", "llama-3.1-8b-instant"]),
    });
  }

  if (process.env.OPENROUTER_API_KEY?.trim()) {
    const envModel = (process.env.OPENROUTER_MODEL || "").trim();
    providers.push({
      id: "openrouter",
      label: "OpenRouter",
      apiKey: process.env.OPENROUTER_API_KEY.trim(),
      models: dedupe([
        envModel,
        "google/gemma-4-31b-it:free",
        "google/gemma-4-26b-a4b-it:free",
        "z-ai/glm-5.3:free",
        "nvidia/nemotron-3.5-super-vl:free",
      ]),
    });
  }

  return providers;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 20000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Native Google Gemini REST API call with full Gemini 3.x thoughtSignature preservation.
 */
async function callGeminiModel(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: InternalMessage[],
  tools: ToolDefinition[]
): Promise<ModelTurnResult> {
  const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [];

  for (const msg of messages) {
    if (msg.role === "user") {
      contents.push({ role: "user", parts: [{ text: msg.content }] });
    } else if (msg.role === "assistant") {
      const parts: Array<Record<string, unknown>> = [];
      if (msg.content) parts.push({ text: msg.content });
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        for (const tc of msg.toolCalls) {
          const fcPart: Record<string, unknown> = {
            functionCall: {
              name: tc.name,
              args: tc.arguments,
            },
          };
          if (tc.thoughtSignature) {
            fcPart.thoughtSignature = tc.thoughtSignature;
          }
          parts.push(fcPart);
        }
      }
      if (parts.length > 0) {
        contents.push({ role: "model", parts });
      }
    } else if (msg.role === "tool") {
      let parsedResponse: Record<string, unknown>;
      try {
        const raw = JSON.parse(msg.content);
        parsedResponse =
          typeof raw === "object" && raw !== null && !Array.isArray(raw)
            ? (raw as Record<string, unknown>)
            : { result: raw };
      } catch {
        parsedResponse = { result: msg.content };
      }

      const responsePart = {
        functionResponse: {
          name: msg.toolName,
          response: parsedResponse,
        },
      };

      const prev = contents[contents.length - 1];
      if (prev && prev.role === "user" && prev.parts.some((p) => "functionResponse" in p)) {
        prev.parts.push(responsePart);
      } else {
        contents.push({ role: "user", parts: [responsePart] });
      }
    }
  }

  const functionDeclarations = tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: {
      type: "OBJECT",
      properties: Object.fromEntries(
        Object.entries(t.parameters.properties).map(([k, v]) => [
          k,
          {
            type: v.type.toUpperCase(),
            description: v.description,
            ...(v.enum ? { enum: v.enum } : {}),
          },
        ])
      ),
      ...(t.parameters.required && t.parameters.required.length > 0
        ? { required: t.parameters.required }
        : {}),
    },
  }));

  const body = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents,
    tools: [{ function_declarations: functionDeclarations }],
    tool_config: { function_calling_config: { mode: "AUTO" } },
    generationConfig: {
      temperature: 0.15,
      maxOutputTokens: 1024,
    },
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini ${model} HTTP ${res.status}: ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
          thought?: boolean;
          thoughtSignature?: string;
          functionCall?: { name: string; args?: Record<string, unknown> };
        }>;
      };
    }>;
  };

  const parts = data.candidates?.[0]?.content?.parts || [];
  const textChunks: string[] = [];
  const toolCalls: InternalToolCall[] = [];

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.text && !p.thought) textChunks.push(p.text);
    if (p.functionCall) {
      toolCalls.push({
        id: `gemini_call_${Date.now()}_${i}`,
        name: p.functionCall.name,
        arguments: p.functionCall.args || {},
        thoughtSignature: p.thoughtSignature,
      });
    }
  }

  return {
    text: textChunks.join("").trim(),
    toolCalls,
    provider: `Google Gemini (${model})`,
  };
}

/**
 * Standard OpenAI-compatible Chat Completions call for Groq & OpenRouter.
 */
async function callOpenAICompatibleModel(
  providerId: "groq" | "openrouter",
  providerLabel: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: InternalMessage[],
  tools: ToolDefinition[]
): Promise<ModelTurnResult> {
  const endpoint =
    providerId === "groq"
      ? "https://api.groq.com/openai/v1/chat/completions"
      : "https://openrouter.ai/api/v1/chat/completions";

  const openAiMessages: Array<Record<string, unknown>> = [
    { role: "system", content: systemPrompt },
  ];

  for (const msg of messages) {
    if (msg.role === "user") {
      openAiMessages.push({ role: "user", content: msg.content });
    } else if (msg.role === "assistant") {
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        openAiMessages.push({
          role: "assistant",
          content: msg.content || null,
          tool_calls: msg.toolCalls.map((tc) => ({
            id: tc.id,
            type: "function",
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.arguments),
            },
          })),
        });
      } else {
        openAiMessages.push({ role: "assistant", content: msg.content });
      }
    } else if (msg.role === "tool") {
      openAiMessages.push({
        role: "tool",
        tool_call_id: msg.toolCallId,
        content: msg.content,
      });
    }
  }

  const openAiTools = tools.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (providerId === "openrouter") {
    headers["HTTP-Referer"] = "https://shifacare-ai.vercel.app";
    headers["X-Title"] = "ShifaCare AI Clinic Assistant";
  }

  const requestPayload: Record<string, unknown> = {
    model,
    messages: openAiMessages,
    tools: openAiTools,
    tool_choice: "auto",
    temperature: 0.15,
    max_tokens: 1024,
  };
  if (providerId === "groq") {
    requestPayload.parallel_tool_calls = false;
  }

  const res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(requestPayload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`${providerLabel} (${model}) HTTP ${res.status}: ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id: string;
          function: { name: string; arguments: string };
        }>;
      };
    }>;
  };

  const msg = data.choices?.[0]?.message;
  const toolCalls: InternalToolCall[] = (msg?.tool_calls || []).map((tc, idx) => {
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = JSON.parse(tc.function.arguments || "{}");
    } catch {
      parsedArgs = {};
    }
    return {
      id: tc.id || `call_${Date.now()}_${idx}`,
      name: tc.function.name,
      arguments: parsedArgs,
    };
  });

  return {
    text: (msg?.content || "").trim(),
    toolCalls,
    provider: `${providerLabel} (${model})`,
  };
}

/**
 * Multi-provider AI call with automatic model & provider failover:
 * Gemini (3.5-flash-lite -> 3.5-flash -> 3.1-flash-lite) -> Groq -> OpenRouter (:free tool models).
 */
export async function callClinicModel(
  systemPrompt: string,
  messages: InternalMessage[],
  tools: ToolDefinition[]
): Promise<ModelTurnResult> {
  const providers = getConfiguredProviders();
  if (providers.length === 0) {
    throw new AIServiceUnavailableError(
      "No AI API key is configured yet. Please add GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY to .env.local (or Vercel Environment Variables)."
    );
  }

  const errors: string[] = [];

  for (const provider of providers) {
    for (const model of provider.models) {
      try {
        if (provider.id === "gemini") {
          return await callGeminiModel(
            provider.apiKey,
            model,
            systemPrompt,
            messages,
            tools
          );
        } else {
          return await callOpenAICompatibleModel(
            provider.id,
            provider.label,
            provider.apiKey,
            model,
            systemPrompt,
            messages,
            tools
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[AI Router] ${provider.label} (${model}) failed:`, msg);
        errors.push(`${provider.label}/${model}`);
      }
    }
  }

  throw new AIServiceUnavailableError(
    `The AI assistant service is temporarily unavailable after trying ${errors.length} model(s). Please wait a moment and try again, or contact reception.`
  );
}
