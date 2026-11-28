import { ENV } from "../_core/env";

/**
 * Minimal OpenAI-compatible chat client for the built-in Manus LLM endpoint.
 * Supports streaming text + tool-call deltas and JSON-schema structured output.
 */

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type ToolSpec = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } };

export const MODELS = {
  get router() {
    return process.env.NEURA_ROUTER_MODEL || "gemini-3.5-flash-lite";
  },
  get agent() {
    return process.env.NEURA_AGENT_MODEL || "gpt-5.5";
  },
};

export class LLMError extends Error {
  constructor(message: string, readonly status: number | null, readonly retryable: boolean) {
    super(message);
    this.name = "LLMError";
  }
}

function endpoint() {
  const base = ENV.forgeApiUrl.trim();
  if (!base || !ENV.forgeApiKey) throw new LLMError("The AI model service is not configured.", null, false);
  return `${base.replace(/\/$/, "")}/v1/chat/completions`;
}

async function post(body: Record<string, unknown>, signal: AbortSignal, timeoutMs: number): Promise<Response> {
  const url = endpoint();
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${ENV.forgeApiKey}` },
        body: JSON.stringify(body),
        signal: AbortSignal.any([signal, timeout]),
      });
      if (res.ok) return res;
      const text = (await res.text()).slice(0, 300);
      const retryable = res.status === 429 || res.status >= 500;
      lastErr = new LLMError(`AI model request failed (${res.status}): ${text}`, res.status, retryable);
      if (!retryable) throw lastErr;
    } catch (error) {
      if (signal.aborted) throw error;
      if (error instanceof LLMError && !error.retryable) throw error;
      lastErr = timeout.aborted ? new LLMError("AI model request timed out.", null, true) : error;
    }
    await new Promise(r => setTimeout(r, 600 * 2 ** attempt));
  }
  throw lastErr instanceof LLMError ? lastErr : new LLMError("AI model service is unreachable.", null, true);
}

export type StreamResult = { content: string; toolCalls: ToolCall[]; finishReason: string | null };

/** Stream a chat completion. Text deltas are passed to onDelta as they arrive. */
export async function streamChat(opts: {
  model?: string;
  messages: ChatMessage[];
  tools?: ToolSpec[];
  signal: AbortSignal;
  onDelta?: (text: string) => void;
  maxTokens?: number;
}): Promise<StreamResult> {
  const body: Record<string, unknown> = {
    model: opts.model ?? MODELS.agent,
    messages: opts.messages,
    stream: true,
    max_tokens: opts.maxTokens ?? 4096,
  };
  if (opts.tools?.length) {
    body.tools = opts.tools;
    body.tool_choice = "auto";
  }
  const res = await post(body, opts.signal, 120_000);
  if (!res.body) throw new LLMError("AI model returned no stream.", null, true);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let finishReason: string | null = null;
  const calls = new Map<number, ToolCall>();

  const handle = (data: string) => {
    if (data === "[DONE]") return;
    let json: any;
    try {
      json = JSON.parse(data);
    } catch {
      return;
    }
    const choice = json.choices?.[0];
    if (!choice) return;
    const delta = choice.delta ?? {};
    if (typeof delta.content === "string" && delta.content) {
      content += delta.content;
      opts.onDelta?.(delta.content);
    }
    for (const tc of delta.tool_calls ?? []) {
      const idx = typeof tc.index === "number" ? tc.index : calls.size;
      const cur = calls.get(idx) ?? { id: "", type: "function" as const, function: { name: "", arguments: "" } };
      if (tc.id) cur.id = tc.id;
      if (tc.function?.name) cur.function.name += tc.function.name;
      if (tc.function?.arguments) cur.function.arguments += tc.function.arguments;
      calls.set(idx, cur);
    }
    if (choice.finish_reason) finishReason = choice.finish_reason;
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line.startsWith("data:")) handle(line.slice(5).trim());
    }
  }
  if (buffer.trim().startsWith("data:")) handle(buffer.trim().slice(5).trim());

  const toolCalls = Array.from(calls.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([i, c]) => ({ ...c, id: c.id || `call_${i}_${Date.now()}` }))
    .filter(c => c.function.name);
  return { content, toolCalls, finishReason };
}

/** Non-streaming structured output with a JSON schema. */
export async function jsonChat<T>(opts: {
  model?: string;
  messages: ChatMessage[];
  schemaName: string;
  schema: Record<string, unknown>;
  signal: AbortSignal;
  maxTokens?: number;
}): Promise<T> {
  const res = await post(
    {
      model: opts.model ?? MODELS.router,
      messages: opts.messages,
      max_tokens: opts.maxTokens ?? 800,
      response_format: { type: "json_schema", json_schema: { name: opts.schemaName, strict: true, schema: opts.schema } },
    },
    opts.signal,
    30_000
  );
  const json: any = await res.json();
  const text: string = json.choices?.[0]?.message?.content ?? "";
  const cleaned = text.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  return JSON.parse(cleaned) as T;
}
