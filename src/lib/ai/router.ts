import type { ToolDefinition } from "./tools";

export interface InternalToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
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
  model: string;
}

export function getConfiguredProviders(): ProviderConfig[] {
  const providers: ProviderConfig[] = [];

  if (process.env.GEMINI_API_KEY?.trim()) {
    providers.push({
      id: "gemini",
      label: "Google Gemini",
      apiKey: process.env.GEMINI_API_KEY.trim(),
      model: (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim(),
    });
  }

  if (process.env.GROQ_API_KEY?.trim()) {
    providers.push({
      id: "groq",
      label: "Groq",
      apiKey: process.env.GROQ_API_KEY.trim(),
      model: (process.env.GROQ_MODEL || "llama-3.3-70b-versatile").trim(),
    });
  }

  if (process.env.OPENROUTER_API_KEY?.trim()) {
    providers.push({
      id: "openrouter",
      label: "OpenRouter",
      apiKey: process.env.OPENROUTER_API_KEY.trim(),
      model: (
        process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free"
      ).trim(),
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
 * Native Google Gemini REST API call with deterministic function calling.
 */
async function callGeminiProvider(
  cfg: ProviderConfig,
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
          parts.push({
            functionCall: {
              name: tc.name,
              args: tc.arguments,
            },
          });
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

      // Gemini requires consecutive functionResponse parts to be grouped in one 'user' turn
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

  const isGemini25Flash = cfg.model.includes("2.5-flash");
  const generationConfig: Record<string, unknown> = {
    temperature: 0.15,
    maxOutputTokens: 1024,
  };
  if (isGemini25Flash) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const body = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents,
    tools: [{ function_declarations: functionDeclarations }],
    tool_config: { function_calling_config: { mode: "AUTO" } },
    generationConfig,
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    cfg.model
  )}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini ${cfg.model} HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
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
    if (p.text) textChunks.push(p.text);
    if (p.functionCall) {
      toolCalls.push({
        id: `gemini_call_${Date.now()}_${i}`,
        name: p.functionCall.name,
        arguments: p.functionCall.args || {},
      });
    }
  }

  return {
    text: textChunks.join("").trim(),
    toolCalls,
    provider: `${cfg.label} (${cfg.model})`,
  };
}

/**
 * Standard OpenAI-compatible Chat Completions call for Groq & OpenRouter.
 */
async function callOpenAICompatibleProvider(
  cfg: ProviderConfig,
  systemPrompt: string,
  messages: InternalMessage[],
  tools: ToolDefinition[]
): Promise<ModelTurnResult> {
  const endpoint =
    cfg.id === "groq"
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
    Authorization: `Bearer ${cfg.apiKey}`,
  };
  if (cfg.id === "openrouter") {
    headers["HTTP-Referer"] = "https://shifacare-ai.vercel.app";
    headers["X-Title"] = "ShifaCare AI Clinic Assistant";
  }

  const requestPayload: Record<string, unknown> = {
    model: cfg.model,
    messages: openAiMessages,
    tools: openAiTools,
    tool_choice: "auto",
    temperature: 0.15,
    max_tokens: 1024,
  };
  if (cfg.id === "groq") {
    requestPayload.parallel_tool_calls = false;
  }

  const res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(requestPayload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`${cfg.label} (${cfg.model}) HTTP ${res.status}: ${errText.slice(0, 300)}`);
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
    provider: `${cfg.label} (${cfg.model})`,
  };
}

/**
 * Multi-provider AI call with automatic failover across Gemini -> Groq -> OpenRouter.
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
    try {
      if (provider.id === "gemini") {
        try {
          return await callGeminiProvider(provider, systemPrompt, messages, tools);
        } catch (primaryErr) {
          // If gemini-2.5-flash fails, automatically try gemini-2.0-flash on the same key before failing over
          if (provider.model !== "gemini-2.0-flash") {
            console.warn("[AI Router] Primary Gemini model failed, trying gemini-2.0-flash:", primaryErr);
            return await callGeminiProvider(
              { ...provider, model: "gemini-2.0-flash" },
              systemPrompt,
              messages,
              tools
            );
          }
          throw primaryErr;
        }
      } else {
        return await callOpenAICompatibleProvider(provider, systemPrompt, messages, tools);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[AI Router] Provider ${provider.label} failed:`, msg);
      errors.push(`${provider.label}: ${msg}`);
    }
  }

  throw new AIServiceUnavailableError(
    `The AI assistant service is temporarily unavailable (${errors.length} provider(s) failed). Please wait a moment and try again, or contact reception.`
  );
}
