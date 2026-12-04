import { DISCLAIMER } from "@/lib/drafts";
import { getCircuitBreaker } from "@/lib/resilience/circuit-breaker";
import { logger } from "@/lib/logger";

export type Provider = "workers-ai" | "sarvam" | "openai" | "anthropic" | "gemini";

const PROVIDERS: readonly Provider[] = ["workers-ai", "sarvam", "openai", "anthropic", "gemini"];

/** Default Workers AI model: free-plan model that keeps the disclaimer and placeholders intact (~25 neurons per draft). */
export const DEFAULT_WORKERS_AI_MODEL = "@cf/google/gemma-4-26b-a4b-it";
export const DEFAULT_SARVAM_MODEL = "glm5.3";

interface WorkersAiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

/**
 * The Workers AI binding (`"ai": { "binding": "AI" }` in wrangler.jsonc), when running inside a Cloudflare Worker.
 * OpenNext keeps the request's Cloudflare env on this global symbol; reading it directly avoids a hard dependency.
 */
function workersAiBinding(): WorkersAiBinding | undefined {
  const ctx = (globalThis as Record<symbol, { env?: Record<string, unknown> } | undefined>)[
    Symbol.for("__cloudflare-context__")
  ];
  const ai = ctx?.env?.AI as WorkersAiBinding | undefined;
  return ai && typeof ai.run === "function" ? ai : undefined;
}

function hasWorkersAiRest(): boolean {
  return !!(process.env.CF_ACCOUNT_ID && process.env.CF_AI_API_TOKEN);
}

export function activeProvider(): Provider | null {
  if (process.env.AI_PROVIDER === "off" || process.env.AI_PROVIDER === "local") return null;
  const forced = process.env.AI_PROVIDER as Provider | undefined;
  const has: Record<Provider, boolean> = {
    "workers-ai": !!workersAiBinding() || hasWorkersAiRest(),
    sarvam: !!process.env.SARVAM_API_KEY,
    openai: !!process.env.OPENAI_API_KEY,
    anthropic: !!process.env.ANTHROPIC_API_KEY,
    gemini: !!process.env.GEMINI_API_KEY,
  };
  if (forced && has[forced]) return forced;
  return PROVIDERS.find((p) => has[p]) ?? null;
}

const PROMPT = (body: string) =>
  `You are assisting a Company Secretary in India. Improve the clarity and consistency of this DRAFT without adding facts, dates, names or legal claims that are not already present. Keep every placeholder in [square brackets], keep the DRAFT/NOT LEGAL ADVICE disclaimer at the top verbatim, and never state that anything was held, passed, allotted or filed. Reply with only the revised draft as plain text: no Markdown, no options and no commentary.\n\n${body}`;

type ChatJson = {
  choices?: { message?: { content?: string | null } }[];
  response?: string;
  result?: { choices?: { message?: { content?: string | null } }[]; response?: string };
};

/** Reads the answer from an OpenAI-style or classic Workers AI response. */
export function chatText(j: ChatJson): string {
  const r = j.result ?? j;
  return r.choices?.[0]?.message?.content ?? r.response ?? "";
}

async function callWorkersAi(text: string, signal: AbortSignal): Promise<string> {
  const model = process.env.WORKERS_AI_MODEL ?? DEFAULT_WORKERS_AI_MODEL;
  const input = {
    messages: [{ role: "user", content: text }],
    max_tokens: 4000,
    // Gemma 4 and similar models think by default; polishing doesn't need it and it would eat the token budget.
    chat_template_kwargs: { enable_thinking: false },
    reasoning_effort: "low",
  };
  const binding = workersAiBinding();
  if (binding) return chatText((await binding.run(model, input)) as ChatJson);
  const r = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/ai/v1/chat/completions`,
    {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.CF_AI_API_TOKEN}` },
      body: JSON.stringify({ model, ...input }),
    },
  );
  if (!r.ok) throw new Error(`Workers AI ${r.status}`);
  return chatText((await r.json()) as ChatJson);
}

async function callSarvam(text: string, signal: AbortSignal): Promise<string> {
  const r = await fetch("https://api.sarvam.ai/v2/chat/completions", {
    method: "POST",
    signal,
    headers: { "content-type": "application/json", "api-subscription-key": process.env.SARVAM_API_KEY ?? "" },
    body: JSON.stringify({
      model: process.env.SARVAM_MODEL ?? DEFAULT_SARVAM_MODEL,
      messages: [{ role: "user", content: text }],
      // GLM-5.3 always reasons and reasoning counts against max_tokens; "low" keeps it to a few tokens here.
      reasoning_effort: "low",
      max_tokens: 6000,
    }),
  });
  if (!r.ok) throw new Error(`Sarvam ${r.status}`);
  return chatText((await r.json()) as ChatJson);
}

async function callProvider(p: Provider, text: string): Promise<string> {
  const ctl = AbortSignal.timeout(Number(process.env.AI_TIMEOUT_MS) || 45_000);
  if (p === "workers-ai") return callWorkersAi(text, ctl);
  if (p === "sarvam") return callSarvam(text, ctl);
  if (p === "openai") {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: ctl,
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        messages: [{ role: "user", content: text }],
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
        messages: [{ role: "user", content: text }],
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
    body: JSON.stringify({ contents: [{ parts: [{ text }] }] }),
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
      const out = await callProvider(p, PROMPT(body));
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

const RESOLUTION_PROMPT = (instruction: string, company: string) =>
  `You are assisting a Company Secretary in India. Write a DRAFT board resolution under the Companies Act, 2013 for the company below, following this request: "${instruction.replace(/"/g, "'")}".\nCompany facts you may use (do not invent others): ${company}\nRules: put every fact you were not given (names, amounts, dates, DINs, section numbers you are unsure of) in [square brackets] as a placeholder; never state that anything was held, passed, allotted or filed; use RESOLVED THAT / RESOLVED FURTHER THAT clauses; plain text only, no Markdown and no commentary.`;

/**
 * A first draft of a board resolution from a plain-language request. Returns null when no AI provider is
 * configured or the call fails, so the caller can fall back to templates.
 */
export async function aiResolutionDraft(instruction: string, company: string): Promise<{ body: string; generator: string } | null> {
  const p = activeProvider();
  if (!p) return null;
  const breaker = getCircuitBreaker({ name: `ai-${p}`, failureThreshold: 3, cooldownMs: 60_000, halfOpenSuccesses: 1 });
  return breaker.execute(
    async () => {
      const out = (await callProvider(p, RESOLUTION_PROMPT(instruction, company))).trim();
      if (out.length < 40) return null;
      return { body: `${DISCLAIMER}\n\n${out}`, generator: p };
    },
    (err) => {
      logger.warn("AI resolution draft failed", { provider: p, error: err instanceof Error ? err.message : String(err) });
      return null;
    },
  );
}
