import { DISCLAIMER } from "@/lib/drafts";
import { getCircuitBreaker } from "@/lib/resilience/circuit-breaker";
import { logger } from "@/lib/logger";

export type Provider = "openai" | "anthropic" | "gemini";

export function activeProvider(): Provider | null {
  const forced = process.env.AI_PROVIDER as Provider | undefined;
  const has = {
    openai: !!process.env.OPENAI_API_KEY,
    anthropic: !!process.env.ANTHROPIC_API_KEY,
    gemini: !!process.env.GEMINI_API_KEY,
  };
  if (forced && has[forced]) return forced;
  return (["openai", "anthropic", "gemini"] as const).find((p) => has[p]) ?? null;
}

const PROMPT = (body: string) =>
  `You are assisting a Company Secretary in India. Improve the clarity and consistency of this DRAFT without adding facts, dates, names or legal claims that are not already present. Keep every placeholder in [square brackets], keep the DRAFT/NOT LEGAL ADVICE disclaimer at the top verbatim, and never state that anything was held, passed, allotted or filed.\n\n${body}`;

async function callProvider(p: Provider, text: string): Promise<string> {
  const ctl = AbortSignal.timeout(20_000);
  if (p === "openai") {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: ctl,
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        messages: [{ role: "user", content: PROMPT(text) }],
      }),
    });
    if (!r.ok) throw new Error(`OpenAI ${r.status}`);
    const j = (await r.json()) as { choices: { message: { content: string } }[] };
    return j.choices[0]?.message.content ?? "";
  }
  if (p === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: ctl,
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY ?? "",
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL ?? "claude-3-5-haiku-latest",
        max_tokens: 3000,
        messages: [{ role: "user", content: PROMPT(text) }],
      }),
    });
    if (!r.ok) throw new Error(`Anthropic ${r.status}`);
    const j = (await r.json()) as { content: { text: string }[] };
    return j.content[0]?.text ?? "";
  }
  const model = process.env.GEMINI_MODEL ?? "gemini-1.5-flash";
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    signal: ctl,
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
    body: JSON.stringify({ contents: [{ parts: [{ text: PROMPT(text) }] }] }),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}`);
  const j = (await r.json()) as { candidates: { content: { parts: { text: string }[] } }[] };
  return j.candidates[0]?.content.parts[0]?.text ?? "";
}

/**
 * Optionally polishes a deterministic draft with an LLM guarded by a 3-state circuit breaker.
 * Fails fast to deterministic local templates whenever the circuit is OPEN, provider fails, or disclaimer is dropped.
 */
export async function polishDraft(body: string): Promise<{ body: string; generator: string }> {
  const p = activeProvider();
  if (!p) return { body, generator: "local-template" };

  const breaker = getCircuitBreaker({
    name: `ai-${p}`,
    failureThreshold: 3,
    cooldownMs: 60_000,
    halfOpenSuccesses: 1,
  });

  return breaker.execute(
    async () => {
      const out = await callProvider(p, body);
      if (!out.includes(DISCLAIMER.slice(0, 40))) {
        return { body, generator: "local-template (LLM output rejected: disclaimer missing)" };
      }
      return { body: out, generator: `${p} (polished from local template)` };
    },
    (err) => {
      logger.warn("AI draft polish failed or circuit open; using deterministic local template", {
        provider: p,
        circuitState: breaker.getState(),
        error: err instanceof Error ? err.message : String(err),
      });
      return {
        body,
        generator: `local-template (circuit ${breaker.getState().toLowerCase()} fallback)`,
      };
    },
  );
}
