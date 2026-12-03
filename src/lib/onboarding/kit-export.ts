"use client";

import type { CompanyLetterhead } from "@/lib/ops/store";
import { buildDocx, toPng } from "@/lib/letterhead/exporters";
import { ensureContrastOnWhite } from "@/lib/letterhead/color";
import type { KitDocument } from "./kit";
import { buildIcs, buildZip, fileSafe, type CalendarItem, type ZipEntry } from "./kit-files";

/**
 * Turns the generated kit into files: one branded Word document per paper (letterhead in the header and
 * footer), one combined PDF, the seal as PNG/SVG, and the compliance calendar as .ics. Runs in the browser.
 */

const SIGN = /^\[\[sign:([^|\]]*)\|?([^\]]*)\]\]$/;

async function blobBytes(b: Blob): Promise<Uint8Array> {
  return new Uint8Array(await b.arrayBuffer());
}

export interface KitExtras {
  sealSvg?: string | null;
  calendar: CalendarItem[];
  orgChartText: string;
  signatureBlockText: string;
}

/** All kit documents as Word files plus the seal, calendar and a blank letterhead, in one ZIP. */
export async function buildKitZip(lh: CompanyLetterhead, docs: KitDocument[], extras: KitExtras, onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const entries: ZipEntry[] = [];
  const total = docs.length + 2;
  let done = 0;
  const tick = () => onProgress?.(++done, total);

  entries.push({ name: "00 Letterhead (blank).docx", data: await blobBytes(await buildDocx(lh, { body: " " })) });
  tick();
  for (const [i, d] of docs.entries()) {
    const blob = await buildKitDocx(lh, d);
    entries.push({ name: `${String(i + 1).padStart(2, "0")} ${fileSafe(d.title, "docx")}`, data: await blobBytes(blob) });
    tick();
  }
  const enc = new TextEncoder();
  if (extras.sealSvg) {
    entries.push({ name: "Brand/Company seal.svg", data: enc.encode(extras.sealSvg) });
    const png = await toPng(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(extras.sealSvg)}`, 900).catch(() => null);
    if (png) entries.push({ name: "Brand/Company seal.png", data: png.data });
  }
  if (lh.logoDataUrl) {
    const logo = await toPng(lh.logoDataUrl, 1000).catch(() => null);
    if (logo) entries.push({ name: "Brand/Logo.png", data: logo.data });
  }
  entries.push({ name: "Brand/Signature block.txt", data: enc.encode(extras.signatureBlockText) });
  entries.push({ name: "Brand/Brand colours.txt", data: enc.encode(paletteText(lh)) });
  if (extras.orgChartText) entries.push({ name: "Org chart.txt", data: enc.encode(extras.orgChartText) });
  if (extras.calendar.length) entries.push({ name: "Compliance calendar.ics", data: enc.encode(buildIcs(lh.companyName, extras.calendar)) });
  entries.push({ name: "Combined PDF.pdf", data: await blobBytes(await buildKitPdf(lh, docs)) });
  tick();
  return new Blob([buildZip(entries) as BlobPart], { type: "application/zip" });
}

/** Signature lines become a printed "For <company> / line / name / title" block; **bold** is kept for Word. */
export function kitBodyForWord(text: string, companyName: string): string {
  return text
    .split("\n")
    .map((line) => {
      const m = SIGN.exec(line.trim());
      return m ? `For and on behalf of ${companyName}\n\n\n______________________________\n**${m[1]!.trim()}**\n${m[2]!.trim()}` : line;
    })
    .join("\n");
}

/** Skip the ribbon title when the document already opens with the same heading. */
function needsTitle(d: KitDocument): boolean {
  const first = d.text.split("\n").find((l) => l.trim())?.replace(/\*\*/g, "").trim().toLowerCase() ?? "";
  return first !== d.title.toLowerCase();
}

export async function buildKitDocx(lh: CompanyLetterhead, d: KitDocument): Promise<Blob> {
  return buildDocx(lh, { title: needsTitle(d) ? d.title : undefined, body: kitBodyForWord(d.text, lh.companyName), noSignatureBlock: true });
}

function paletteText(lh: CompanyLetterhead): string {
  const p = lh.design.palette;
  return [`${lh.companyName} brand colours`, "", `Primary   ${p.primary}`, `Secondary ${p.secondary}`, `Ink       ${p.ink}`, `Tint      ${p.tint}`, ""].join("\n");
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** jsPDF's built-in fonts are Latin-1: swap the few characters they can't draw. */
function pdfSafe(s: string): string {
  return s
    .replace(/₹\s?/g, "Rs. ")
    .replace(/[‐-‒]/g, "-")
    .replace(/[^\x09\x0a\x0d\x20-\x7e -ÿ–—‘’“”•…]/g, "");
}

/** All kit documents in one PDF, each on the company's letterhead, with page numbers. */
export async function buildKitPdf(lh: CompanyLetterhead, docs: KitDocument[]): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: lh.design.paper === "Letter" ? "letter" : "a4" });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 54;
  const accent = ensureContrastOnWhite(lh.design.palette.primary, 4.5);
  const ink = lh.design.palette.ink;
  const logo = lh.logoDataUrl ? await toPng(lh.logoDataUrl, 300).catch(() => null) : null;
  const logoUrl = logo ? `data:image/png;base64,${toBase64(logo.data)}` : null;
  const ids = [
    lh.design.entityType === "llp" ? (lh.design.llpin ? `LLPIN ${lh.design.llpin}` : "") : lh.cin ? `CIN ${lh.cin}` : "",
    lh.gstin ? `GSTIN ${lh.gstin}` : "",
    lh.design.pan && lh.design.showIds.pan ? `PAN ${lh.design.pan}` : "",
  ].filter(Boolean);
  const contact = [lh.phone, lh.email, lh.website.replace(/^https?:\/\//, "")].filter(Boolean).join("  ·  ");

  const header = () => {
    let x = M;
    if (logoUrl && logo) {
      const s = Math.min(40 / logo.width, 40 / logo.height);
      pdf.addImage(logoUrl, "PNG", M, 34, logo.width * s, logo.height * s);
      x = M + logo.width * s + 12;
    }
    pdf.setTextColor(ink);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.text(pdfSafe(lh.companyName), x, 50, { maxWidth: W - x - M });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor("#5b636b");
    if (lh.registeredAddress) pdf.text(pdfSafe(lh.registeredAddress), x, 63, { maxWidth: W - x - M });
    if (contact) pdf.text(pdfSafe(contact), x, 73, { maxWidth: W - x - M });
    pdf.setDrawColor(lh.design.palette.primary);
    pdf.setLineWidth(1.4);
    pdf.line(M, 84, W - M, 84);
  };
  const footer = (page: number, of: number) => {
    pdf.setDrawColor("#d4d7db");
    pdf.setLineWidth(0.5);
    pdf.line(M, H - 44, W - M, H - 44);
    pdf.setFontSize(7.5);
    pdf.setTextColor("#5b636b");
    pdf.text(pdfSafe(ids.join("   ·   ")), M, H - 32);
    pdf.text(`${page} / ${of}`, W - M, H - 32, { align: "right" });
  };

  const bodyTop = 110;
  const bottom = H - 64;
  let y = bodyTop;
  const newPage = () => {
    pdf.addPage();
    header();
    y = bodyTop;
  };
  header();
  docs.forEach((d, idx) => {
    if (idx > 0) newPage();
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.setTextColor(accent);
    if (needsTitle(d)) {
      for (const line of pdf.splitTextToSize(pdfSafe(d.title.toUpperCase()), W - 2 * M) as string[]) {
        pdf.text(line, M, y);
        y += 15;
      }
      y += 8;
    }
    pdf.setTextColor("#1f262d");
    for (const raw of d.text.split("\n")) {
      const sign = SIGN.exec(raw.trim());
      if (sign) {
        if (y + 70 > bottom) newPage();
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(10);
        pdf.text(pdfSafe(`For and on behalf of ${lh.companyName}`), M, y + 6);
        pdf.setDrawColor("#9aa1a8");
        pdf.line(M, y + 46, M + 190, y + 46);
        pdf.setFont("helvetica", "bold");
        pdf.text(pdfSafe(sign[1]!.trim()), M, y + 58);
        pdf.setFont("helvetica", "normal");
        pdf.text(pdfSafe(sign[2]!.trim()), M, y + 70);
        y += 86;
        continue;
      }
      const bold = /^\*\*[^*]+\*\*$/.test(raw.trim()) || /^"?\*\*RESOLVED/.test(raw.trim());
      const text = pdfSafe(raw.replace(/\*\*([^*]+)\*\*/g, "$1"));
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      pdf.setFontSize(10);
      if (!text.trim()) {
        y += 7;
        continue;
      }
      for (const line of pdf.splitTextToSize(text, W - 2 * M) as string[]) {
        if (y > bottom) newPage();
        pdf.text(line, M, y);
        y += 14;
      }
      y += 3;
    }
  });
  const pages = pdf.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p);
    footer(p, pages);
  }
  return pdf.output("blob");
}
