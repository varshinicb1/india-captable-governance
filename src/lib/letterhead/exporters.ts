"use client";

import type { CompanyLetterhead } from "@/lib/ops/store";
import { ensureContrastOnWhite, readableOn } from "./color";
import { resolveSignatory, type FontPairId, type LetterheadDesign } from "./design";
import { contactIconDataUrl, emblemNameSize, type ContactIcon } from "./contact-icons";

/* ------------------------------------------------------------------ */
/* Shared helpers                                                       */
/* ------------------------------------------------------------------ */

export function safeFileName(name: string, ext: string): string {
  const base = name.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "letterhead";
  return `${base}.${ext}`;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = src;
  });
}

/** Rasterise any image data URL (SVG included) to PNG bytes, keeping its aspect ratio. */
export async function toPng(src: string, maxSide = 600): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  try {
    const img = await loadImage(src);
    const w0 = img.naturalWidth || 300;
    const h0 = img.naturalHeight || 300;
    const scale = maxSide / Math.max(w0, h0);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w0 * scale));
    canvas.height = Math.max(1, Math.round(h0 * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    if (!blob) return null;
    return { data: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
  } catch {
    return null;
  }
}

/** Serialise an on-screen SVG (e.g. the company seal) to a standalone SVG string. */
export function svgMarkup(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
  clone.removeAttribute("class");
  clone.removeAttribute("style");
  return new XMLSerializer().serializeToString(clone);
}

export function svgDataUrl(svg: SVGSVGElement): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup(svg))}`;
}

/** Download a seal or office stamp as a transparent PNG (print quality) or as SVG. */
export async function downloadSvgImage(svg: SVGSVGElement, baseName: string, format: "png" | "svg"): Promise<void> {
  if (format === "svg") {
    downloadBlob(new Blob([svgMarkup(svg)], { type: "image/svg+xml" }), safeFileName(baseName, "svg"));
    return;
  }
  const png = await toPng(svgDataUrl(svg), 1200);
  if (!png) throw new Error("Couldn't render the image.");
  downloadBlob(new Blob([png.data as BlobPart], { type: "image/png" }), safeFileName(baseName, "png"));
}

export function downloadSeal(svg: SVGSVGElement, companyName: string, format: "png" | "svg"): Promise<void> {
  return downloadSvgImage(svg, `${companyName} seal`, format);
}

/* ------------------------------------------------------------------ */
/* PDF                                                                  */
/* ------------------------------------------------------------------ */

/** Render the on-screen sheet to a print-resolution PDF (A4 or US Letter), splitting long documents over pages. */
export async function exportPdf(node: HTMLElement, paper: "A4" | "Letter", filename: string): Promise<void> {
  const [{ toCanvas }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
  const canvas = await toCanvas(node, {
    pixelRatio: 3,
    backgroundColor: "#ffffff",
    cacheBust: false,
    style: { borderRadius: "0", boxShadow: "none" },
  });
  const pdf = new jsPDF({ unit: "mm", format: paper === "Letter" ? "letter" : "a4", compress: true });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const pxPerMm = canvas.width / pageW;
  const pagePx = Math.floor(pageH * pxPerMm);
  const pages = Math.max(1, Math.ceil((canvas.height - 2) / pagePx));
  for (let i = 0; i < pages; i += 1) {
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = Math.min(pagePx, canvas.height - i * pagePx);
    const ctx = slice.getContext("2d");
    if (!ctx) break;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(canvas, 0, i * pagePx, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
    if (i > 0) pdf.addPage();
    pdf.addImage(slice.toDataURL("image/jpeg", 0.93), "JPEG", 0, 0, pageW, slice.height / pxPerMm, undefined, "FAST");
  }
  pdf.setProperties({ title: filename.replace(/\.pdf$/, ""), creator: "Stakethread" });
  pdf.save(filename);
}

/* ------------------------------------------------------------------ */
/* Watermark image (Word)                                               */
/* ------------------------------------------------------------------ */

/**
 * Bake the watermark into a transparent PNG at its final strength, so Word shows it the same as the preview:
 * upright and in colour for "centred", tilted and grey for "diagonal".
 */
export async function watermarkPng(
  lh: Pick<CompanyLetterhead, "logoDataUrl" | "companyName" | "watermarkText" | "watermarkOpacity">,
  design: Pick<LetterheadDesign, "watermarkStyle" | "palette">,
): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  try {
    const opacity = Math.max(0.03, Math.min(0.3, lh.watermarkOpacity ?? 0.06));
    const centred = design.watermarkStyle === "centred";
    const text = centred ? lh.watermarkText.trim() : (lh.watermarkText || lh.companyName).trim();
    const size = 1000;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.globalAlpha = opacity;
    ctx.translate(size / 2, size / 2);
    if (!centred) {
      ctx.rotate((-24 * Math.PI) / 180);
      ctx.filter = "grayscale(1)";
    }
    const mark = text ? size * 0.62 : size * 0.9;
    const top = text ? -mark / 2 - size * 0.08 : -mark / 2;
    if (lh.logoDataUrl) {
      const img = await loadImage(lh.logoDataUrl);
      const w0 = img.naturalWidth || 300;
      const h0 = img.naturalHeight || 300;
      const k = mark / Math.max(w0, h0);
      ctx.drawImage(img, (-w0 * k) / 2, top + (mark - h0 * k) / 2, w0 * k, h0 * k);
      // Logos on a white square: drop the white so Word doesn't show a faint box behind the text.
      const px = ctx.getImageData(0, 0, size, size);
      for (let i = 0; i < px.data.length; i += 4) {
        if ((px.data[i] ?? 0) > 238 && (px.data[i + 1] ?? 0) > 238 && (px.data[i + 2] ?? 0) > 238) px.data[i + 3] = 0;
      }
      ctx.putImageData(px, 0, 0);
    } else {
      ctx.fillStyle = design.palette.primary;
      ctx.beginPath();
      ctx.roundRect(-mark / 2, top, mark, mark, mark * 0.22);
      ctx.fill();
    }
    if (text) {
      ctx.filter = "none";
      ctx.fillStyle = design.palette.primary;
      ctx.textAlign = "center";
      ctx.font = `700 ${Math.round(size * 0.055)}px Arial, sans-serif`;
      ctx.fillText(text.toUpperCase().split("").join(String.fromCharCode(8202)), 0, top + mark + size * 0.1, size * 0.95);
    }
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    if (!blob) return null;
    return { data: new Uint8Array(await blob.arrayBuffer()), width: size, height: size };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Word (.docx)                                                         */
/* ------------------------------------------------------------------ */

const WORD_FONTS: Record<FontPairId, { heading: string; body: string }> = {
  modern: { heading: "Calibri", body: "Calibri" },
  editorial: { heading: "Georgia", body: "Calibri" },
  corporate: { heading: "Arial", body: "Arial" },
  classic: { heading: "Georgia", body: "Georgia" },
  geometric: { heading: "Century Gothic", body: "Calibri" },
  luxe: { heading: "Garamond", body: "Georgia" },
  tech: { heading: "Segoe UI", body: "Calibri" },
};

const BAND_TEMPLATES = new Set(["modern", "split", "wave", "corner"]);
const CENTRED_TEMPLATES = new Set(["classic", "letterpress"]);

export interface DocxOptions {
  title?: string;
  body?: string;
  signatoryId?: string | null;
  /** PNG data URL of the seal, when the seal should be printed. */
  sealPng?: string | null;
  /** Office stamp (e.g. CONFIDENTIAL) as an image data URL, and where it goes. */
  markPng?: string | null;
  markPlacement?: "top" | "signature";
  /** Leave out the trailing "For <company>" signature block (the body already has its own). */
  noSignatureBlock?: boolean;
}

/**
 * Build a Word document that carries the letterhead in its header and footer, so it works as a reusable template:
 * every new page in Word gets the same header, footer and colours.
 */
export async function exportDocx(lh: CompanyLetterhead, opts: DocxOptions, filename: string): Promise<void> {
  downloadBlob(await buildDocx(lh, opts), filename);
}

/** The same Word document as a Blob (for zipping several documents together). */
export async function buildDocx(lh: CompanyLetterhead, opts: DocxOptions): Promise<Blob> {
  const d = await import("docx");
  const design = lh.design;
  const fonts = WORD_FONTS[design.font] ?? WORD_FONTS.modern;
  const hex = (c: string) => c.replace("#", "").toUpperCase();
  const accent = hex(ensureContrastOnWhite(design.palette.primary, 4.5));
  const ink = hex(design.palette.ink);
  const band = BAND_TEMPLATES.has(lh.templateStyle);
  const centred = CENTRED_TEMPLATES.has(lh.templateStyle);
  const bandFill = hex(lh.templateStyle === "modern" ? design.palette.ink : design.palette.primary);
  const onBand = hex(readableOn(`#${bandFill}`));
  const grey = "5B636B";
  const isUs = lh.jurisdiction === "US";
  const letter = design.paper === "Letter";

  const logo = lh.logoDataUrl ? await toPng(lh.logoDataUrl, 400) : null;
  const signer = resolveSignatory(design, lh, opts.signatoryId);
  const sig = signer.signatureDataUrl ? await toPng(signer.signatureDataUrl, 500) : null;
  const seal = opts.sealPng ? await toPng(opts.sealPng, 500) : null;
  const mark = opts.markPng ? await toPng(opts.markPng, 600) : null;
  const markTop = mark && opts.markPlacement !== "signature";
  const emblem = lh.templateStyle === "emblem";
  const wm = lh.watermarkEnabled ? await watermarkPng(lh, design) : null;
  const iconPngs = emblem
    ? Object.fromEntries(
        await Promise.all(
          (["address", "email", "web", "phone"] as ContactIcon[]).map(async (k) => [k, await toPng(contactIconDataUrl(k, `#${accent}`), 64)] as const),
        ),
      )
    : {};

  const run = (text: string, o: Partial<{ bold: boolean; size: number; color: string; font: string; italics: boolean; caps: boolean }> = {}) =>
    new d.TextRun({ text, bold: o.bold, size: o.size ?? 18, color: o.color ?? grey, font: o.font ?? fonts.body, italics: o.italics, allCaps: o.caps });

  const fit = (img: { width: number; height: number }, maxW: number, maxH: number) => {
    const s = Math.min(maxW / img.width, maxH / img.height);
    return { width: Math.round(img.width * s), height: Math.round(img.height * s) };
  };

  const ids: string[] = [];
  if (isUs) {
    if (lh.cin && design.showIds.cin) ids.push(`DE File No. ${lh.cin}`);
    if (lh.gstin && design.showIds.gstin) ids.push(`EIN ${lh.gstin}`);
  } else {
    if (design.entityType === "llp" ? design.llpin : lh.cin) ids.push(design.entityType === "llp" ? `LLPIN ${design.llpin}` : `CIN ${lh.cin}`);
    if (lh.gstin && design.showIds.gstin) ids.push(`GSTIN ${lh.gstin}`);
    if (design.pan && design.showIds.pan) ids.push(`PAN ${design.pan}`);
    if (design.tan && design.showIds.tan) ids.push(`TAN ${design.tan}`);
    if (design.udyam && design.showIds.udyam) ids.push(`Udyam ${design.udyam}`);
    if (design.iec && design.showIds.iec) ids.push(`IEC ${design.iec}`);
  }
  const web = lh.website.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const contacts = [lh.phone, lh.email, web].filter(Boolean);

  const nameColor = band ? onBand : ink;
  const subColor = band ? onBand : accent;
  const detailColor = band ? onBand : grey;

  const identity: InstanceType<typeof d.Paragraph>[] = [
    new d.Paragraph({
      alignment: centred ? d.AlignmentType.CENTER : d.AlignmentType.LEFT,
      children: [run(lh.companyName, { bold: true, size: centred ? 30 : 26, color: nameColor, font: fonts.heading, caps: centred })],
    }),
  ];
  if (lh.tagline) identity.push(new d.Paragraph({ alignment: centred ? d.AlignmentType.CENTER : d.AlignmentType.LEFT, children: [run(lh.tagline, { size: 17, color: subColor })] }));
  if (design.formerName) identity.push(new d.Paragraph({ alignment: centred ? d.AlignmentType.CENTER : d.AlignmentType.LEFT, children: [run(`(Formerly known as ${design.formerName})`, { size: 15, italics: true, color: detailColor })] }));

  const logoPara = logo
    ? new d.Paragraph({
        alignment: centred ? d.AlignmentType.CENTER : d.AlignmentType.LEFT,
        children: [new d.ImageRun({ type: "png", data: logo.data, transformation: fit(logo, 56, 56) })],
      })
    : null;

  const none = { style: d.BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const noBorders = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };
  const shading = band ? { type: d.ShadingType.CLEAR, color: "auto", fill: bandFill } : undefined;
  const cellMargins = band ? { top: 160, bottom: 160, left: 200, right: 200 } : { top: 0, bottom: 80, left: 0, right: 120 };

  let headerChildren: Array<InstanceType<typeof d.Paragraph> | InstanceType<typeof d.Table>>;
  if (emblem) {
    const nameHalfPts = Math.round(emblemNameSize(lh.companyName) * 1.45);
    headerChildren = [
      new d.Table({
        width: { size: 100, type: d.WidthType.PERCENTAGE },
        borders: noBorders,
        rows: [
          new d.TableRow({
            children: [
              ...(logo
                ? [
                    new d.TableCell({
                      width: { size: 18, type: d.WidthType.PERCENTAGE },
                      verticalAlign: d.VerticalAlign.CENTER,
                      borders: noBorders,
                      margins: { top: 0, bottom: 0, left: 0, right: 160 },
                      children: [new d.Paragraph({ children: [new d.ImageRun({ type: "png", data: logo.data, transformation: fit(logo, 104, 104) })] })],
                    }),
                  ]
                : []),
              new d.TableCell({
                width: { size: logo ? 82 : 100, type: d.WidthType.PERCENTAGE },
                verticalAlign: d.VerticalAlign.CENTER,
                borders: noBorders,
                margins: { top: 0, bottom: 0, left: 0, right: 0 },
                children: [
                  new d.Paragraph({
                    border: { bottom: { style: d.BorderStyle.SINGLE, size: 18, color: hex(design.palette.primary), space: 4 } },
                    children: [run(lh.companyName, { bold: true, size: nameHalfPts, color: accent, font: fonts.heading, caps: true })],
                  }),
                  ...identity.slice(1),
                ],
              }),
            ],
          }),
        ],
      }),
    ];
  } else if (centred) {
    headerChildren = [
      ...(logoPara ? [logoPara] : []),
      ...identity,
      new d.Paragraph({
        alignment: d.AlignmentType.CENTER,
        border: { bottom: { style: d.BorderStyle.DOUBLE, size: 6, color: hex(design.palette.primary), space: 6 } },
        children: [run([lh.registeredAddress, ...contacts].filter(Boolean).join("  ·  "), { size: 15 })],
      }),
    ];
  } else {
    const right = [
      ...contacts.map((c) => new d.Paragraph({ alignment: d.AlignmentType.RIGHT, children: [run(c, { size: 16, color: detailColor })] })),
    ];
    headerChildren = [
      new d.Table({
        width: { size: 100, type: d.WidthType.PERCENTAGE },
        borders: {
          ...noBorders,
          bottom: band ? none : { style: d.BorderStyle.SINGLE, size: 6, color: hex(design.palette.primary) },
        },
        rows: [
          new d.TableRow({
            children: [
              ...(logoPara
                ? [new d.TableCell({ width: { size: 12, type: d.WidthType.PERCENTAGE }, verticalAlign: d.VerticalAlign.CENTER, shading, margins: cellMargins, borders: noBorders, children: [logoPara] })]
                : []),
              new d.TableCell({
                width: { size: logoPara ? 53 : 65, type: d.WidthType.PERCENTAGE },
                verticalAlign: d.VerticalAlign.CENTER,
                shading,
                margins: cellMargins,
                borders: noBorders,
                children: [
                  ...identity,
                  ...(lh.registeredAddress && !band ? [new d.Paragraph({ children: [run(lh.registeredAddress, { size: 15 })] })] : []),
                ],
              }),
              new d.TableCell({ width: { size: 35, type: d.WidthType.PERCENTAGE }, verticalAlign: d.VerticalAlign.CENTER, shading, margins: cellMargins, borders: noBorders, children: right.length ? right : [new d.Paragraph("")] }),
            ],
          }),
        ],
      }),
      ...(band ? [new d.Paragraph({ border: { bottom: { style: d.BorderStyle.SINGLE, size: 18, color: hex(design.palette.primary), space: 1 } }, children: [] })] : []),
    ];
  }

  const footerLines = [
    [lh.registeredAddress, design.corporateAddress ? `Corp. Office: ${design.corporateAddress}` : ""].filter(Boolean).join("   |   "),
    ids.join("   ·   "),
    lh.footerNote,
  ].filter(Boolean);
  const iconRun = (k: ContactIcon) => {
    const png = (iconPngs as Record<string, { data: Uint8Array } | null>)[k];
    return png ? [new d.ImageRun({ type: "png", data: png.data, transformation: { width: 11, height: 11 } }), new d.TextRun({ text: " " })] : [];
  };
  const emblemAddress = lh.registeredAddress || design.corporateAddress;
  type IconItem = { icon?: ContactIcon; text: string };
  const contactPair: IconItem[] = [];
  if (lh.email) contactPair.push({ icon: "email", text: lh.email });
  if (web) contactPair.push({ icon: "web", text: web });
  const emblemLines: IconItem[][] = [
    emblemAddress ? [{ icon: "address" as const, text: emblemAddress }] : [],
    design.corporateAddress && lh.registeredAddress ? [{ text: `Corp. Office: ${design.corporateAddress}` }] : [],
    contactPair,
    lh.phone ? [{ icon: "phone" as const, text: lh.phone }] : [],
    ids.length ? [{ text: ids.join("  ·  ") }] : [],
    lh.footerNote ? [{ text: lh.footerNote }] : [],
  ].filter((l) => l.length > 0);
  const footer = new d.Footer({
    children: emblem
      ? emblemLines.map(
          (line, i) =>
            new d.Paragraph({
              alignment: d.AlignmentType.CENTER,
              spacing: { after: 30 },
              border: i === 0 ? { top: { style: d.BorderStyle.SINGLE, size: 18, color: hex(design.palette.primary), space: 6 } } : undefined,
              children: line.flatMap((item, j) => [
                ...(j > 0 ? [new d.TextRun({ text: "     " })] : []),
                ...(item.icon ? iconRun(item.icon) : []),
                run(item.text, { size: 15, bold: Boolean(item.icon), color: "4A525A" }),
              ]),
            }),
        )
      : footerLines.map(
      (line, i) =>
        new d.Paragraph({
          alignment: d.AlignmentType.CENTER,
          border: i === 0 ? { top: { style: d.BorderStyle.SINGLE, size: 6, color: hex(design.palette.primary), space: 6 } } : undefined,
          children: [run(line, { size: 14, font: i === 1 ? "Consolas" : fonts.body })],
        }),
    ),
  });

  const bodyParas: Array<InstanceType<typeof d.Paragraph> | InstanceType<typeof d.Table>> = [];
  if (mark && markTop) {
    bodyParas.push(
      new d.Paragraph({
        alignment: d.AlignmentType.RIGHT,
        spacing: { after: 120 },
        children: [new d.ImageRun({ type: "png", data: mark.data, transformation: fit(mark, 170, 48) })],
      }),
    );
  }
  if (opts.title) {
    bodyParas.push(
      new d.Paragraph({
        spacing: { before: 120, after: 240 },
        border: { bottom: { style: d.BorderStyle.DASHED, size: 4, color: hex(design.palette.primary), space: 4 } },
        children: [run(opts.title, { bold: true, size: 20, color: accent, caps: true })],
      }),
    );
  }
  const bodyText = opts.body?.trim()
    ? opts.body
    : `Date: ${new Date().toLocaleDateString(isUs ? "en-US" : "en-IN", { day: "2-digit", month: "long", year: "numeric" })}\n\nTo,\n[Recipient name]\n[Address]\n\nSubject: [Subject]\n\nDear [Name],\n\n[Start typing your letter here.]`;
  for (const line of bodyText.split("\n")) {
    // **bold** spans (headings, "RESOLVED THAT") stay bold in Word.
    const parts = line.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
    const runs = parts.length
      ? parts.map((p) => (/^\*\*[^*]+\*\*$/.test(p) ? run(p.slice(2, -2), { size: 21, color: "1F262D", bold: true }) : run(p, { size: 21, color: "1F262D" })))
      : [run("", { size: 21 })];
    bodyParas.push(new d.Paragraph({ spacing: { after: 60, line: 300 }, children: runs }));
  }

  const markInRow = mark && !markTop;
  if (!opts.noSignatureBlock && (design.showSignatory || seal || markInRow)) {
    const sigCell = [
      new d.Paragraph({ spacing: { before: 480 }, children: [run(`For ${lh.companyName}`, { size: 19, color: "3A424A" })] }),
      sig
        ? new d.Paragraph({ children: [new d.ImageRun({ type: "png", data: sig.data, transformation: fit(sig, 170, 56) })] })
        : new d.Paragraph({ spacing: { before: 600 }, children: [] }),
      new d.Paragraph({
        border: { top: { style: d.BorderStyle.SINGLE, size: 4, color: "9AA1A8", space: 2 } },
        children: [run(signer.name || "Authorised Signatory", { bold: true, size: 20, color: ink })],
      }),
      new d.Paragraph({ children: [run(signer.title || "Director", { size: 18 })] }),
    ];
    bodyParas.push(
      new d.Table({
        width: { size: 100, type: d.WidthType.PERCENTAGE },
        borders: noBorders,
        rows: [
          new d.TableRow({
            children: [
              new d.TableCell({ width: { size: 45, type: d.WidthType.PERCENTAGE }, borders: noBorders, verticalAlign: d.VerticalAlign.BOTTOM, children: design.showSignatory ? sigCell : [new d.Paragraph("")] }),
              new d.TableCell({
                width: { size: 55, type: d.WidthType.PERCENTAGE },
                borders: noBorders,
                verticalAlign: d.VerticalAlign.BOTTOM,
                children: [
                  new d.Paragraph({
                    children: [
                      ...(seal ? [new d.ImageRun({ type: "png", data: seal.data, transformation: fit(seal, 110, 110) })] : []),
                      ...(seal && markInRow ? [new d.TextRun({ text: "    " })] : []),
                      ...(markInRow ? [new d.ImageRun({ type: "png", data: mark.data, transformation: fit(mark, 160, 86) })] : []),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    );
  }

  const doc = new d.Document({
    creator: "Stakethread",
    title: opts.title || `${lh.companyName} letterhead`,
    styles: { default: { document: { run: { font: fonts.body, size: 21 } } } },
    sections: [
      {
        properties: {
          page: {
            size: letter ? { width: 12240, height: 15840 } : { width: 11906, height: 16838 },
            margin: { top: 2268, bottom: 1700, left: 1134, right: 1134, header: 567, footer: 454 },
          },
        },
        headers: {
          default: new d.Header({
            children: [
              ...headerChildren,
              ...(wm
                ? [
                    new d.Paragraph({
                      children: [
                        new d.ImageRun({
                          type: "png",
                          data: wm.data,
                          transformation: (() => {
                            const pagePx = letter ? 816 : 794;
                            const side = Math.round(pagePx * (design.watermarkStyle === "centred" ? design.watermarkScale / 100 : 0.62));
                            return { width: side, height: side };
                          })(),
                          floating: {
                            horizontalPosition: { relative: d.HorizontalPositionRelativeFrom.PAGE, align: d.HorizontalPositionAlign.CENTER },
                            verticalPosition: { relative: d.VerticalPositionRelativeFrom.PAGE, align: d.VerticalPositionAlign.CENTER },
                            behindDocument: true,
                            allowOverlap: true,
                            wrap: { type: d.TextWrappingType.NONE },
                          },
                        }),
                      ],
                    }),
                  ]
                : []),
            ],
          }),
        },
        footers: { default: footer },
        children: bodyParas,
      },
    ],
  });
  return d.Packer.toBlob(doc);
}
