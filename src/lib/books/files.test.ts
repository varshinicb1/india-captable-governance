import { describe, expect, it } from "vitest";
import { NOT_A_PAPER, NOT_TEXT, PAPER_TOO_BIG, readUpload, uploadProblem } from "./files";

const file = (bytes: number[] | string, name: string) => new File([typeof bytes === "string" ? bytes : new Uint8Array(bytes)], name);

describe("a file chosen on the entry form", () => {
  it("refuses a renamed file before it is sent", async () => {
    expect(await readUpload(file("MZ program", "bill.pdf"), true)).toEqual({ error: NOT_A_PAPER });
    expect(await readUpload(file([0xff, 0xd8, 0xff, 0, 0], "statement.csv"), false)).toEqual({ error: NOT_TEXT });
  });
  it("refuses a photo over 5 MB and reads a statement as text", async () => {
    expect(await readUpload(new File([new Uint8Array([0xff, 0xd8, 0xff]), new Uint8Array(5_000_000)], "a.jpg"), true)).toEqual({ error: PAPER_TOO_BIG });
    const text = await readUpload(file("Date,Narration\n", "december.csv"), false);
    expect(text).toEqual({ content: "Date,Narration\n" });
    expect("content" in text && uploadProblem(text.content)).toBeNull();
  });
});
