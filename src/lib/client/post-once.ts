/**
 * Sends a form with a key, so the server saves it once (lib/save-once.ts). Taps in quick succession and a retry after
 * a lost connection carry the same key. Entering the same details again a few seconds later is a new form.
 */
const SETTLE_MS = 3_000;
const keys = new Map<string, string>();

export async function postOnce(url: string, body: unknown): Promise<Response> {
  const text = JSON.stringify(body);
  const form = `${url}\n${text}`;
  const key = keys.get(form) ?? crypto.randomUUID();
  keys.set(form, key);
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: text });
  setTimeout(() => {
    if (keys.get(form) === key) keys.delete(form);
  }, SETTLE_MS);
  return res;
}
