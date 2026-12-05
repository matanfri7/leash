import Anthropic from "@anthropic-ai/sdk";

export const LLM_TIMEOUT_MS = 8000;

let _client: Anthropic | null = null;
function client(): Anthropic {
  if (!_client) _client = new Anthropic({ maxRetries: 0 });
  return _client;
}

export class LlmUnavailableError extends Error {}

/**
 * One structured-output call with a hard 8s timeout. Any failure (timeout, API error,
 * refusal, unparseable output) throws LlmUnavailableError so the caller can fail closed.
 */
export async function llmJson<T>(opts: {
  system: string;
  user: string;
  schema: Record<string, unknown>;
  model?: string;
  timeoutMs?: number;
}): Promise<T> {
  const model = opts.model || process.env.JUDGE_MODEL || "claude-sonnet-5-5";
  const timeoutMs = opts.timeoutMs ?? LLM_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await client().beta.messages.create(
      {
        model,
        max_tokens: 1024,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: opts.system,
        output_config: {
          effort: "low",
          format: { type: "json_schema", schema: opts.schema },
        },
        messages: [{ role: "user", content: opts.user }],
      },
      { signal: controller.signal, timeout: timeoutMs },
    );
    if (res.stop_reason === "refusal") {
      throw new LlmUnavailableError("model refused");
    }
    const text = res.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") throw new LlmUnavailableError("no text output");
    return JSON.parse(text.text) as T;
  } catch (err) {
    if (err instanceof LlmUnavailableError) throw err;
    if (controller.signal.aborted) {
      throw new LlmUnavailableError(`timed out after ${timeoutMs}ms`);
    }
    if (err instanceof Anthropic.APIError) {
      throw new LlmUnavailableError(`API error ${err.status ?? ""}: ${err.message}`.trim());
    }
    throw new LlmUnavailableError(err instanceof Error ? err.message : String(err));
  } finally {
    clearTimeout(timer);
  }
}
