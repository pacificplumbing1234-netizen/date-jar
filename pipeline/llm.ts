import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

export const MODEL = "claude-haiku-5-5";

// Claude Haiku 5.5, prompts up to 100K tokens (USD per million tokens).
// Above 100K input tokens the rate card is five times higher, so every
// request here stays far below that (a triage batch is a few thousand tokens).
const PRICE = { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 };
const MAX_INPUT_TOKENS_GUARD = 60_000;

export interface Usage {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

const usage: Usage = {
  calls: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

export function getUsage(): Usage & { estimatedCostUsd: number } {
  const cost =
    (usage.inputTokens * PRICE.input +
      usage.outputTokens * PRICE.output +
      usage.cacheReadTokens * PRICE.cacheRead +
      usage.cacheWriteTokens * PRICE.cacheWrite) /
    1_000_000;
  return { ...usage, estimatedCostUsd: Math.round(cost * 10_000) / 10_000 };
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // Resolves ANTHROPIC_API_KEY (or an `ant auth login` profile) from the environment.
  client ??= new Anthropic({ maxRetries: 3 });
  return client;
}

export function loadPrompt(name: "triage" | "enrich" | "affirm"): string {
  return fs
    .readFileSync(path.join(process.cwd(), "pipeline", "prompts", `${name}.md`), "utf8")
    .trim();
}

/** House rule: no em dashes anywhere in generated copy. */
export function cleanCopy(s: string): string {
  return s
    .replace(/\s*[—―]\s*/g, ", ")
    .replace(/\s+,/g, ",")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export class LlmError extends Error {}

/**
 * One structured call. The schema is enforced by the API (structured outputs)
 * and then validated again by zod on our side.
 */
export async function callStructured<T extends z.ZodType>(opts: {
  system: string;
  user: string;
  schema: T;
  maxTokens?: number;
}): Promise<z.infer<T>> {
  // ~4 chars per token is a safe overestimate for a guard rail.
  const roughTokens = Math.ceil((opts.system.length + opts.user.length) / 3);
  if (roughTokens > MAX_INPUT_TOKENS_GUARD) {
    throw new LlmError(`request too large (${roughTokens} est. tokens); split the batch`);
  }

  const response = await getClient().messages.parse({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 16000,
    // The rubric is identical across batches, so it is cached.
    system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: opts.user }],
    output_config: { effort: "medium", format: zodOutputFormat(opts.schema) },
  });

  usage.calls++;
  usage.inputTokens += response.usage.input_tokens;
  usage.outputTokens += response.usage.output_tokens;
  usage.cacheReadTokens += response.usage.cache_read_input_tokens ?? 0;
  usage.cacheWriteTokens += response.usage.cache_creation_input_tokens ?? 0;

  if (response.stop_reason === "refusal") {
    throw new LlmError("model declined the request");
  }
  if (response.stop_reason === "max_tokens") {
    throw new LlmError("response cut off at max_tokens");
  }
  if (response.parsed_output == null) {
    throw new LlmError("response did not match the schema");
  }
  return response.parsed_output as z.infer<T>;
}

export function describeError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return "Anthropic API key is missing or invalid";
  if (err instanceof Anthropic.RateLimitError) return "rate limited by the Anthropic API";
  if (err instanceof Anthropic.APIError) return `Anthropic API error ${err.status}: ${err.message}`;
  if (err instanceof Error) return err.message;
  return String(err);
}

export function isAuthError(err: unknown): boolean {
  return err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError;
}
