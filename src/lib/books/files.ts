/** The files MyCA keeps. Safe in the browser, and used again on the server, so both go by the same rules. */

export const TEXT_MOST = 1_000_000;
export const PAPER_MOST = 5_000_000;
export const TEXT_TOO_BIG = "That file is over 1 MB. Split it into shorter periods.";
export const PAPER_TOO_BIG = "That file is over 5 MB. Scan or photograph it again at a smaller size.";
export const NOT_A_PAPER = "That file isn't a PDF, JPG or PNG, whatever its name says. Choose another one.";
export const NOT_TEXT = "That file isn't text. Use the CSV file from your bank.";

const STARTS = [
  ["application/pdf", [0x25, 0x50, 0x44, 0x46, 0x2d]],
  ["image/jpeg", [0xff, 0xd8, 0xff]],
  ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
] as const;
export type PaperType = (typeof STARTS)[number][0];

/** What a file is by its first bytes. Its name and the browser's guess can both be wrong. */
export const paperType = (first: Uint8Array): PaperType | null => STARTS.find(([, start]) => start.every((b, i) => first[i] === b))?.[0] ?? null;

/** Plain text, with nothing a text file can't hold. */
export const isText = (s: string) => !/[\u0000\uFFFD]/.test(s);

/** What is wrong with an upload, or null. A paper travels as "data:application/pdf;base64,…", anything else is text. */
export function uploadProblem(content: string): string | null {
  if (!content.startsWith("data:")) return content.length > TEXT_MOST ? TEXT_TOO_BIG : isText(content) ? null : NOT_TEXT;
  const comma = content.indexOf(",");
  const type = /^data:([a-z]+\/[a-z]+);base64$/.exec(content.slice(0, comma))?.[1];
  const body = content.slice(comma + 1);
  if (!type || body.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body)) return NOT_A_PAPER;
  if ((body.length / 4) * 3 - (body.endsWith("==") ? 2 : body.endsWith("=") ? 1 : 0) > PAPER_MOST) return PAPER_TOO_BIG;
  const first = Uint8Array.from(atob(body.slice(0, 16)), (c) => c.charCodeAt(0));
  return paperType(first) === type ? null : NOT_A_PAPER;
}

/** Reads a chosen file into what `uploadProblem` checks. `papers`: this form takes a PDF or photo, and otherwise text. */
export async function readUpload(file: File, papers: boolean): Promise<{ content: string } | { error: string }> {
  const type = papers ? paperType(new Uint8Array(await file.slice(0, 8).arrayBuffer())) : null;
  if (papers && !type) return { error: NOT_A_PAPER };
  if (file.size > (type ? PAPER_MOST : TEXT_MOST)) return { error: type ? PAPER_TOO_BIG : TEXT_TOO_BIG };
  if (!type) {
    const text = await file.text();
    return isText(text) ? { content: text } : { error: NOT_TEXT };
  }
  const url = await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(file);
  }).catch(() => null);
  return url ? { content: `data:${type};base64,${url.slice(url.indexOf(",") + 1)}` } : { error: "That file couldn't be read. Choose it again." };
}
