/** Postgres can't store a null character or half of an emoji, so a body holding one is refused before it is used. */
const storable = (s: string) => !s.includes("\u0000") && s.isWellFormed();

/** What a body couldn't be read for, in words a person can act on. */
export async function readRequestBody(req: Request, optional = false): Promise<{ body: Record<string, unknown> } | { error: string }> {
  const text = await req.text();
  if (!text.trim()) return optional ? { body: {} } : { error: "The request was empty. Fill in the form and try again." };
  let clean = true;
  let body: unknown;
  try {
    body = JSON.parse(text, (key, value) => {
      if (!storable(key) || (typeof value === "string" && !storable(value))) clean = false;
      return value;
    });
  } catch {
    return { error: "The request wasn't valid JSON." };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "The request must hold the form's details." };
  if (!clean) return { error: "The text has a character we can't save. Remove it and try again." };
  return { body: body as Record<string, unknown> };
}
