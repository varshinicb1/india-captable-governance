/**
 * Minimal, dependency-free .xlsx reader.
 *
 * An .xlsx file is a ZIP of XML parts. We read the ZIP central directory, inflate the parts we need with the
 * platform's DecompressionStream (available in every modern browser and Node 18+), and pull cell values out of
 * the sheet XML. Formulas are read from their cached values, dates are detected from the cell's number format.
 * That covers cap tables exported from Excel, Google Sheets, Numbers, Carta, Qapita and similar tools.
 */

export interface SheetData {
  name: string;
  rows: string[][];
}

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localOffset: number;
}

function readZipDirectory(buf: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  const minPos = Math.max(0, buf.length - 65_557);
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("This file is not a valid .xlsx workbook (ZIP directory not found).");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const entries = new Map<string, ZipEntry>();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== CEN_SIG) throw new Error("Corrupt .xlsx workbook (bad central directory).");
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const name = decoder.decode(buf.subarray(p + 46, p + 46 + nameLen));
    entries.set(name, { name, method, compressedSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readEntry(buf: Uint8Array, entry: ZipEntry): Promise<string> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const p = entry.localOffset;
  if (view.getUint32(p, true) !== LOC_SIG) throw new Error(`Corrupt .xlsx part ${entry.name}.`);
  const nameLen = view.getUint16(p + 26, true);
  const extraLen = view.getUint16(p + 28, true);
  const start = p + 30 + nameLen + extraLen;
  const raw = buf.subarray(start, start + entry.compressedSize);
  let bytes: Uint8Array;
  if (entry.method === 0) bytes = raw;
  else if (entry.method === 8) bytes = await inflateRaw(raw);
  else throw new Error(`Unsupported compression in ${entry.name}.`);
  return new TextDecoder().decode(bytes);
}

export function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, code: string) => {
    if (code === "amp") return "&";
    if (code === "lt") return "<";
    if (code === "gt") return ">";
    if (code === "quot") return '"';
    if (code === "apos") return "'";
    if (code.startsWith("#x")) return String.fromCodePoint(parseInt(code.slice(2), 16));
    return String.fromCodePoint(parseInt(code.slice(1), 10));
  });
}

function textOf(xml: string): string {
  // Concatenate every <t> run (rich text has several), ignoring phonetic <rPh> runs.
  const withoutPhonetic = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let out = "";
  for (const m of withoutPhonetic.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += m[1];
  return decodeXml(out);
}

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? decodeXml(m[1]!) : undefined;
}

function colIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);

function dateStyleFlags(stylesXml: string | null): boolean[] {
  if (!stylesXml) return [];
  const custom = new Map<number, string>();
  for (const m of stylesXml.matchAll(/<numFmt\b[^>]*>/g)) {
    const id = Number(attr(m[0], "numFmtId"));
    const code = attr(m[0], "formatCode") ?? "";
    custom.set(id, code);
  }
  const xfsBlock = stylesXml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/);
  if (!xfsBlock) return [];
  const flags: boolean[] = [];
  for (const m of xfsBlock[1]!.matchAll(/<xf\b[^>]*\/?>/g)) {
    const id = Number(attr(m[0], "numFmtId") ?? 0);
    let isDate = BUILTIN_DATE_FORMATS.has(id);
    const code = custom.get(id);
    if (code) {
      // Strip quoted literals and colour/locale brackets before looking for date tokens.
      const bare = code.replace(/"[^"]*"/g, "").replace(/\[[^\]]*\]/g, "");
      isDate = /[dy]/i.test(bare) || /m{3,}/i.test(bare);
    }
    flags.push(isDate);
  }
  return flags;
}

/** Excel serial date (1900 system) to ISO yyyy-mm-dd. */
export function excelSerialToIso(serial: number): string {
  const ms = Math.round((serial - 25569) * 86_400_000);
  return new Date(ms).toISOString().slice(0, 10);
}

function resolveTarget(target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = `xl/${target}`.split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (part === "..") out.pop();
    else if (part !== ".") out.push(part);
  }
  return out.join("/");
}

function parseSheet(xml: string, shared: string[], dateFlags: boolean[]): string[][] {
  const rows: string[][] = [];
  const sheetData = xml.match(/<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/);
  if (!sheetData) return rows;
  for (const rowMatch of sheetData[1]!.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g)) {
    const rowAttrs = rowMatch[1] ?? "";
    const rowXml = rowMatch[2] ?? "";
    const rNum = Number(attr(` ${rowAttrs}`, "r") ?? rows.length + 1);
    const cells: string[] = [];
    let nextCol = 0;
    for (const c of rowXml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const cAttrs = ` ${c[1] ?? ""}`;
      const inner = c[2] ?? "";
      const ref = attr(cAttrs, "r");
      const col = ref ? colIndex(ref) : nextCol;
      nextCol = col + 1;
      const t = attr(cAttrs, "t");
      const s = Number(attr(cAttrs, "s") ?? -1);
      const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/);
      const v = vMatch ? decodeXml(vMatch[1]!) : "";
      let value = "";
      if (t === "s") value = shared[Number(v)] ?? "";
      else if (t === "inlineStr") value = textOf(inner);
      else if (t === "b") value = v === "1" ? "TRUE" : "FALSE";
      else if (t === "str" || t === "e") value = v;
      else if (v !== "" && s >= 0 && dateFlags[s] && Number.isFinite(Number(v))) value = excelSerialToIso(Number(v));
      else value = v;
      cells[col] = value.trim();
    }
    for (let i = 0; i < cells.length; i++) if (cells[i] === undefined) cells[i] = "";
    while (rows.length < rNum - 1) rows.push([]);
    rows.push(cells);
  }
  return rows;
}

/** Reads every worksheet in an .xlsx workbook into string grids. */
export async function readXlsx(input: ArrayBuffer | Uint8Array): Promise<SheetData[]> {
  const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
  const entries = readZipDirectory(buf);
  const get = async (name: string) => {
    const e = entries.get(name);
    return e ? readEntry(buf, e) : null;
  };

  const workbook = await get("xl/workbook.xml");
  if (!workbook) throw new Error("This file is not an Excel workbook (xl/workbook.xml missing).");
  const rels = (await get("xl/_rels/workbook.xml.rels")) ?? "";
  const relTargets = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id");
    const target = attr(m[0], "Target");
    if (id && target) relTargets.set(id, resolveTarget(target));
  }

  const sharedXml = await get("xl/sharedStrings.xml");
  const shared: string[] = [];
  if (sharedXml) for (const m of sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]!));
  const dateFlags = dateStyleFlags(await get("xl/styles.xml"));

  const sheets: SheetData[] = [];
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(m[0], "name") ?? `Sheet${sheets.length + 1}`;
    const rid = attr(m[0], "r:id");
    const path = (rid && relTargets.get(rid)) ?? `xl/worksheets/sheet${sheets.length + 1}.xml`;
    const xml = await get(path);
    if (!xml) continue;
    sheets.push({ name, rows: parseSheet(xml, shared, dateFlags) });
  }
  return sheets;
}

/** Writes a tiny single-sheet .xlsx (stored, uncompressed) — used by tests to round-trip the reader. */
export function writeXlsxForTest(rows: (string | number)[][], opts: { dateCols?: number[] } = {}): Uint8Array {
  const enc = new TextEncoder();
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const strings: string[] = [];
  const sIdx = (s: string) => {
    let i = strings.indexOf(s);
    if (i < 0) i = strings.push(s) - 1;
    return i;
  };
  const colName = (i: number) => {
    let s = "";
    let n = i + 1;
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  };
  const sheetRows = rows
    .map((r, ri) => {
      const cells = r
        .map((v, ci) => {
          const ref = `${colName(ci)}${ri + 1}`;
          if (typeof v === "number") {
            const style = opts.dateCols?.includes(ci) ? ' s="1"' : "";
            return `<c r="${ref}"${style}><v>${v}</v></c>`;
          }
          return `<c r="${ref}" t="s"><v>${sIdx(v)}</v></c>`;
        })
        .join("");
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join("");
  const files: [string, string][] = [
    [
      "xl/workbook.xml",
      `<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Cap Table" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    ],
    ["xl/worksheets/sheet1.xml", `<?xml version="1.0"?><worksheet><sheetData>${sheetRows}</sheetData></worksheet>`],
    [
      "xl/sharedStrings.xml",
      `<?xml version="1.0"?><sst>${strings.map((s) => `<si><t>${esc(s)}</t></si>`).join("")}</sst>`,
    ],
    [
      "xl/styles.xml",
      `<?xml version="1.0"?><styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
    ],
  ];
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBytes = enc.encode(name);
    const data = enc.encode(content);
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, LOC_SIG, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    local.set(nameBytes, 30);
    const cen = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, CEN_SIG, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cen.set(nameBytes, 46);
    chunks.push(local, data);
    central.push(cen);
    offset += local.length + data.length;
  }
  const cenSize = central.reduce((a, c) => a + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, EOCD_SIG, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cenSize, true);
  ev.setUint32(16, offset, true);
  const all = [...chunks, ...central, eocd];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}
