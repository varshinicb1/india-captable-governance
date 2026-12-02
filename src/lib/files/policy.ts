/**
 * Upload policy: what may be stored, how big it may be, and how a declared file
 * type is checked against the bytes actually received.
 *
 * Every check here is pure so it can be unit-tested without a database or storage.
 */

export const DEFAULT_MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB
/** Lower default on Cloudflare Workers, where encryption and parsing count against a small CPU budget per request. */
export const WORKERS_DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

function onWorkers(): boolean {
  return (
    (globalThis as Record<symbol, unknown>)[Symbol.for("__cloudflare-context__")] !== undefined ||
    (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers")
  );
}

export function maxUploadBytes(): number {
  const raw = Number(process.env.FILE_MAX_UPLOAD_BYTES);
  if (Number.isFinite(raw) && raw > 0) return Math.min(raw, 100 * 1024 * 1024);
  return onWorkers() ? WORKERS_DEFAULT_MAX_UPLOAD_BYTES : DEFAULT_MAX_UPLOAD_BYTES;
}

export type FileKind = "pdf" | "png" | "jpeg" | "webp" | "docx" | "xlsx" | "pptx" | "csv" | "txt";

interface KindSpec {
  extensions: string[];
  mime: string;
  label: string;
}

export const FILE_KINDS: Record<FileKind, KindSpec> = {
  pdf: { extensions: ["pdf"], mime: "application/pdf", label: "PDF" },
  png: { extensions: ["png"], mime: "image/png", label: "PNG image" },
  jpeg: { extensions: ["jpg", "jpeg"], mime: "image/jpeg", label: "JPEG image" },
  webp: { extensions: ["webp"], mime: "image/webp", label: "WebP image" },
  docx: {
    extensions: ["docx"],
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    label: "Word document",
  },
  xlsx: {
    extensions: ["xlsx"],
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    label: "Excel workbook",
  },
  pptx: {
    extensions: ["pptx"],
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    label: "PowerPoint deck",
  },
  csv: { extensions: ["csv"], mime: "text/csv", label: "CSV" },
  txt: { extensions: ["txt"], mime: "text/plain", label: "Text file" },
};

export const ACCEPT_ATTRIBUTE = Object.values(FILE_KINDS)
  .flatMap((k) => k.extensions.map((e) => `.${e}`))
  .join(",");

export const FILE_CATEGORIES = [
  "incorporation",
  "board",
  "shareholder",
  "statutory_register",
  "filing",
  "agreement",
  "financial",
  "esop",
  "kyc",
  "other",
] as const;
export type FileCategory = (typeof FILE_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<FileCategory, string> = {
  incorporation: "Incorporation",
  board: "Board papers",
  shareholder: "Shareholder papers",
  statutory_register: "Statutory registers",
  filing: "MCA and RBI filings",
  agreement: "Agreements",
  financial: "Financials",
  esop: "ESOP",
  kyc: "KYC",
  other: "Other",
};

/**
 * Categories holding records the Companies Act 2013 (s.128, Rule 3 of the Companies
 * (Accounts) Rules, and the registers under s.88) expects to be kept for at least
 * eight years. These cannot be permanently deleted until that period has passed.
 */
export const STATUTORY_CATEGORIES: ReadonlySet<FileCategory> = new Set([
  "incorporation",
  "board",
  "shareholder",
  "statutory_register",
  "filing",
  "financial",
]);
export const STATUTORY_RETENTION_YEARS = 8;

/** Days a deleted (non-statutory) file stays recoverable before it is purged from storage. */
export function deletedRetentionDays(): number {
  const raw = Number(process.env.FILE_DELETED_RETENTION_DAYS);
  return Number.isFinite(raw) && raw >= 0 ? raw : 30;
}

export function retentionUntil(category: FileCategory, from: Date): Date | null {
  if (!STATUTORY_CATEGORIES.has(category)) return null;
  const d = new Date(from);
  d.setUTCFullYear(d.getUTCFullYear() + STATUTORY_RETENTION_YEARS);
  return d;
}

/**
 * Produces a safe display/download name: strips paths, control and shell-significant
 * characters, collapses whitespace, and bounds the length while keeping the extension.
 */
export function sanitizeFilename(input: string): string {
  const base = input.replace(/\\/g, "/").split("/").pop() ?? "";
  let cleaned = base
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f<>:"|?*;$`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  cleaned = cleaned.replace(/^\.+/, "");
  if (!cleaned) cleaned = "file";
  if (cleaned.length > 150) {
    const dot = cleaned.lastIndexOf(".");
    const ext = dot > 0 && cleaned.length - dot <= 8 ? cleaned.slice(dot) : "";
    cleaned = cleaned.slice(0, 150 - ext.length) + ext;
  }
  return cleaned;
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function startsWith(buf: Uint8Array, sig: number[], offset = 0): boolean {
  if (buf.length < offset + sig.length) return false;
  return sig.every((b, i) => buf[offset + i] === b);
}

function asciiIncludes(buf: Uint8Array, needle: string): boolean {
  return Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength).includes(Buffer.from(needle, "latin1"));
}

/** Names of entries in a ZIP archive, read from its central directory. Returns null if it is not a readable ZIP. */
export function listZipEntries(buf: Uint8Array): string[] | null {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  // End of central directory record: signature 0x06054b50, within the last 64 KB + 22 bytes.
  const minPos = Math.max(0, b.length - 65_557);
  let eocd = -1;
  for (let i = b.length - 22; i >= minPos; i--) {
    if (b.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const entries = b.readUInt16LE(eocd + 10);
  let ptr = b.readUInt32LE(eocd + 16);
  const names: string[] = [];
  for (let n = 0; n < entries; n++) {
    if (ptr + 46 > b.length || b.readUInt32LE(ptr) !== 0x02014b50) return null;
    const nameLen = b.readUInt16LE(ptr + 28);
    const extraLen = b.readUInt16LE(ptr + 30);
    const commentLen = b.readUInt16LE(ptr + 32);
    names.push(b.toString("utf8", ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return names;
}

function looksLikeText(buf: Uint8Array): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  for (const byte of sample) {
    if (byte === 0) return false;
    if (byte < 0x09 || (byte > 0x0d && byte < 0x20 && byte !== 0x1b)) return false;
  }
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(
      sample.length === buf.length ? sample : sample.subarray(0, sample.length - 4),
    );
    return true;
  } catch {
    return false;
  }
}

/** Text that would turn into a formula when opened in Excel or Sheets (CSV injection). */
const FORMULA_PREFIX = /(^|[\r\n,;\t]|^\uFEFF)\s*["']?(=|@[A-Za-z]|[+-]\s*[A-Za-z_.]*\s*\()/;

export type InspectionResult = { ok: true; kind: FileKind; mime: string; warnings: string[] } | { ok: false; reason: string };

/**
 * Validates an upload end to end: extension allowlist, size, magic bytes matching the
 * extension, and content rules that block active content (macros, PDF JavaScript and
 * launch actions, embedded executables, spreadsheet formulas in CSV).
 */
export function inspectUpload(name: string, bytes: Uint8Array, maxBytes = maxUploadBytes()): InspectionResult {
  if (bytes.length === 0) return { ok: false, reason: "The file is empty." };
  if (bytes.length > maxBytes) {
    return { ok: false, reason: `The file is larger than the ${Math.round(maxBytes / 1024 / 1024)} MB limit.` };
  }

  const ext = extensionOf(name);
  const kind = (Object.keys(FILE_KINDS) as FileKind[]).find((k) => FILE_KINDS[k].extensions.includes(ext));
  if (!kind) {
    return {
      ok: false,
      reason: `Files of type .${ext || "unknown"} are not accepted. Upload PDF, Word, Excel, PowerPoint, CSV, text, PNG, JPEG or WebP.`,
    };
  }

  // Executables masquerading under an allowed extension.
  if (
    startsWith(bytes, [0x4d, 0x5a]) ||
    startsWith(bytes, [0x7f, 0x45, 0x4c, 0x46]) ||
    startsWith(bytes, [0xcf, 0xfa, 0xed, 0xfe])
  ) {
    return { ok: false, reason: "The file contains executable code and was rejected." };
  }

  const warnings: string[] = [];
  const mismatch = { ok: false as const, reason: `The file contents do not match the .${ext} extension.` };

  switch (kind) {
    case "pdf": {
      const head = bytes.subarray(0, 1024);
      if (!asciiIncludes(head, "%PDF-")) return mismatch;
      for (const marker of ["/JavaScript", "/JS ", "/JS(", "/Launch", "/EmbeddedFile", "/RichMedia", "/XFA"]) {
        if (asciiIncludes(bytes, marker)) {
          return {
            ok: false,
            reason:
              "The PDF contains active content (scripts, launch actions or embedded files). Print or export it to a plain PDF and try again.",
          };
        }
      }
      break;
    }
    case "png":
      if (!startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return mismatch;
      break;
    case "jpeg":
      if (!startsWith(bytes, [0xff, 0xd8, 0xff])) return mismatch;
      break;
    case "webp":
      if (!startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) || !startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return mismatch;
      break;
    case "docx":
    case "xlsx":
    case "pptx": {
      if (!startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return mismatch;
      const entries = listZipEntries(bytes);
      if (!entries) return { ok: false, reason: "The document is damaged or not a valid Office file." };
      const required = { docx: "word/", xlsx: "xl/", pptx: "ppt/" }[kind];
      if (!entries.some((e) => e.startsWith(required)) || !entries.includes("[Content_Types].xml")) return mismatch;
      const lower = entries.map((e) => e.toLowerCase());
      if (lower.some((e) => e.endsWith("vbaproject.bin") || e.includes("activex") || (e.endsWith(".bin") && e.includes("vba")))) {
        return { ok: false, reason: "The document contains macros. Save it as a macro-free file and upload again." };
      }
      if (
        lower.some(
          (e) => /\.(exe|dll|js|vbs|ps1|bat|cmd|scr|jar|msi|hta)$/.test(e) || (e.includes("/embeddings/") && e.endsWith(".exe")),
        )
      ) {
        return { ok: false, reason: "The document contains an embedded program and was rejected." };
      }
      if (lower.some((e) => e.includes("/embeddings/"))) warnings.push("Contains embedded objects.");
      if (lower.some((e) => e.includes("externallink"))) warnings.push("Contains links to external workbooks.");
      break;
    }
    case "csv":
    case "txt": {
      if (!looksLikeText(bytes)) return mismatch;
      const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("utf8");
      if (/<\s*(script|html|svg|iframe)\b/i.test(text.slice(0, 4096))) {
        return { ok: false, reason: "The file contains HTML or script markup and was rejected." };
      }
      if (kind === "csv" && FORMULA_PREFIX.test(text)) {
        return {
          ok: false,
          reason:
            "The CSV contains cells that start with =, +, - or @ followed by a formula. Remove formulas or prefix those cells with an apostrophe.",
        };
      }
      break;
    }
  }

  return { ok: true, kind, mime: FILE_KINDS[kind].mime, warnings };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
