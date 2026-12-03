import { afterEach, describe, expect, it, vi } from "vitest";
import { activeProvider, chatText, polishDraft } from "@/lib/ai";
import { DISCLAIMER } from "@/lib/drafts";

const KEYS = ["AI_PROVIDER", "CF_ACCOUNT_ID", "CF_AI_API_TOKEN", "SARVAM_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY"];
const CTX = Symbol.for("__cloudflare-context__");

afterEach(() => {
  for (const k of KEYS) delete process.env[k];
  delete (globalThis as Record<symbol, unknown>)[CTX];
  vi.unstubAllGlobals();
});

describe("activeProvider", () => {
  it("is null with nothing configured", () => {
    for (const k of KEYS) delete process.env[k];
    expect(activeProvider()).toBeNull();
  });

  it("prefers the free Workers AI binding over paid keys", () => {
    process.env.OPENAI_API_KEY = "x";
    process.env.SARVAM_API_KEY = "x";
    (globalThis as Record<symbol, unknown>)[CTX] = { env: { AI: { run: async () => ({}) } } };
    expect(activeProvider()).toBe("workers-ai");
  });

  it("uses Workers AI over REST when an account and token are set", () => {
    process.env.CF_ACCOUNT_ID = "acc";
    process.env.CF_AI_API_TOKEN = "tok";
    expect(activeProvider()).toBe("workers-ai");
  });

  it("honours AI_PROVIDER, including off", () => {
    process.env.CF_ACCOUNT_ID = "acc";
    process.env.CF_AI_API_TOKEN = "tok";
    process.env.SARVAM_API_KEY = "x";
    process.env.AI_PROVIDER = "sarvam";
    expect(activeProvider()).toBe("sarvam");
    process.env.AI_PROVIDER = "off";
    expect(activeProvider()).toBeNull();
  });
});

describe("chatText", () => {
  it("reads OpenAI-style, REST-wrapped and classic Workers AI shapes", () => {
    expect(chatText({ choices: [{ message: { content: "a" } }] })).toBe("a");
    expect(chatText({ result: { choices: [{ message: { content: "b" } }] } })).toBe("b");
    expect(chatText({ response: "c" })).toBe("c");
  });
});

describe("polishDraft", () => {
  it("polishes through the Workers AI binding", async () => {
    const run = vi.fn(async () => ({ choices: [{ message: { content: `${DISCLAIMER}\n\nPolished [Company Name]` } }] }));
    (globalThis as Record<symbol, unknown>)[CTX] = { env: { AI: { run } } };
    const out = await polishDraft(`${DISCLAIMER}\n\nraw [Company Name]`);
    expect(out.generator).toBe("workers-ai (polished from local template)");
    expect(out.body).toContain("Polished");
    expect(run).toHaveBeenCalledWith("@cf/google/gemma-4-26b-a4b-it", expect.objectContaining({ max_tokens: 4000 }));
  });

  it("calls Sarvam's chat endpoint with the subscription key", async () => {
    process.env.SARVAM_API_KEY = "sk";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: `${DISCLAIMER}\nok` } }] })));
    vi.stubGlobal("fetch", fetchMock);
    const out = await polishDraft(`${DISCLAIMER}\nraw`);
    expect(out.generator).toBe("sarvam (polished from local template)");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.sarvam.ai/v2/chat/completions");
    expect((init.headers as Record<string, string>)["api-subscription-key"]).toBe("sk");
    expect(JSON.parse(init.body as string).model).toBe("glm5.3");
  });

  it("keeps the local template when the model drops the disclaimer", async () => {
    (globalThis as Record<symbol, unknown>)[CTX] = { env: { AI: { run: async () => ({ response: "no disclaimer" }) } } };
    const out = await polishDraft(`${DISCLAIMER}\nraw`);
    expect(out.body).toBe(`${DISCLAIMER}\nraw`);
    expect(out.generator).toMatch(/disclaimer missing/);
  });
});
