import Anthropic from "@anthropic-ai/sdk";

const MODEL = "claude-sonnet-5-6";

/** A failure whose message is safe to show to the reader. */
export class ClaudeError extends Error {}

type Turn = { role: "user" | "assistant"; content: string };

export const str = { type: "string" } as const;
export const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
export const arr = (items: unknown) => ({ type: "array", items });

export async function askClaude<T>(
  system: string,
  messages: Turn[],
  schema: Record<string, unknown>,
): Promise<T> {
  const apiKey = process.env["ANTHROPIC_API_KEY"];
  if (!apiKey) throw new ClaudeError("The Claude API key is not set.");

  const client = new Anthropic({ apiKey, timeout: 180_000, maxRetries: 1 });
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 16000,
    system,
    messages,
    output_config: { format: { type: "json_schema", schema } },
  });

  if (response.stop_reason === "refusal") {
    throw new ClaudeError("Claude declined to respond to this passage.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new ClaudeError("Claude's reply was too long. Try a shorter passage.");
  }
  const text = response.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("");
  return JSON.parse(text) as T;
}

export function describeClaudeError(err: unknown): string {
  if (err instanceof ClaudeError) return err.message;
  if (err instanceof Anthropic.AuthenticationError) {
    return "Claude rejected the API key. Please check it.";
  }
  if (err instanceof Anthropic.RateLimitError) {
    return "Claude is receiving too many requests. Wait a moment and retry.";
  }
  if (err instanceof Anthropic.APIError && /credit balance/i.test(err.message)) {
    return "Your Anthropic account is out of credit.";
  }
  return "Claude could not be reached just now. Please try again.";
}
