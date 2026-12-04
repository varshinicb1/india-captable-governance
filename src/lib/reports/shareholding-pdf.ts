/**
 * Shareholding pattern on the company's letterhead, with a signature block for each director.
 * Built in the browser with a lazily loaded jsPDF from the payload the server returned after
 * recording the export on the audit trail (see shareholding-export.ts).
 */
import { pdfSafe } from "./pdf";
import type { ShareholdingExport } from "./shareholding-export";

type JsPdf = InstanceType<(typeof import("jspdf"))["jsPDF"]>;

const num = (n: number) => Math.round(n).toLocaleString("en-IN");
const pct = (f: number) => `${(f * 100).toFixed(2)}%`;

const INK = "#1d1b18";
const MUTED = "#6b665e";
const RULE = "#e3ddd2";

const HOLDER_TYPE: Record<string, string> = {
  founder: "Promoter / founder",
  investor: "Investor",
  employee: "Employee",
  advisor: "Advisor",
  pool: "ESOP pool",
};

export async function buildShareholdingPatternPdf(x: ShareholdingExport): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf: JsPdf = new jsPDF({ unit: "pt", format: "a4" });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 48;
  const lh = x.letterhead;
  let y = 0;

  const letterhead = () => {
    let textX = M;
    if (lh.logoDataUrl) {
      try {
        const fmt = /png/i.test(lh.logoDataUrl.slice(0, 30)) ? "PNG" : "JPEG";
        pdf.addImage(lh.logoDataUrl, fmt, M, 30, 44, 44);
        textX = M + 56;
      } catch {
        // A logo the PDF library can't read is skipped; the name still prints.
      }
    }
    pdf.setTextColor(INK);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(15);
    pdf.text(pdfSafe(lh.companyName), textX, 46);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(MUTED);
    const line1 = [lh.cin ? `CIN ${lh.cin}` : "", lh.gstin ? `GSTIN ${lh.gstin}` : ""].filter(Boolean).join("   ");
    const line2 = [lh.address].filter(Boolean).join("");
    const line3 = [lh.email, lh.phone, lh.website].filter(Boolean).join("   ");
    let ly = 58;
    for (const l of [line1, line2, line3].filter(Boolean)) {
      const wrapped = pdf.splitTextToSize(pdfSafe(l), W - textX - M) as string[];
      for (const w of wrapped.slice(0, 2)) {
        pdf.text(w, textX, ly);
        ly += 10;
      }
    }
    pdf.setDrawColor(lh.accent);
    pdf.setLineWidth(1.4);
    const ruleY = Math.max(ly + 2, 84);
    pdf.line(M, ruleY, W - M, ruleY);
    y = ruleY + 30;
  };

  const ensure = (space: number) => {
    if (y + space > H - 80) {
      pdf.addPage();
      letterhead();
    }
  };

  const text = (s: string, size: number, opts: { bold?: boolean; color?: string; x?: number; align?: "left" | "right" | "center" } = {}) => {
    pdf.setFont("helvetica", opts.bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(opts.color ?? INK);
    const lines = pdf.splitTextToSize(pdfSafe(s), W - M * 2) as string[];
    for (const l of lines) {
      ensure(size + 4);
      pdf.text(l, opts.x ?? M, y, opts.align ? { align: opts.align } : undefined);
      y += size + 4;
    }
  };

  const table = (head: string[], rows: string[][], widths: number[], numericFrom: number, totals?: string[]) => {
    const total = W - M * 2;
    const xs: number[] = [];
    let acc = M;
    for (const w of widths) {
      xs.push(acc);
      acc += w * total;
    }
    const draw = (cells: string[], bold: boolean, fill?: string) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      pdf.setFontSize(8.5);
      const wrapped = cells.map((c, i) => pdf.splitTextToSize(pdfSafe(c), widths[i]! * total - 6) as string[]);
      const h = Math.max(...wrapped.map((w) => w.length)) * 10.5 + 7;
      ensure(h + 2);
      if (fill) {
        pdf.setFillColor(fill);
        pdf.rect(M, y - 10, total, h, "F");
      }
      pdf.setTextColor(INK);
      wrapped.forEach((lines, i) =>
        lines.forEach((l, k) => {
          const right = i >= numericFrom;
          pdf.text(l, right ? xs[i]! + widths[i]! * total - 3 : xs[i]! + 3, y + k * 10.5, right ? { align: "right" } : undefined);
        }),
      );
      y += h;
      pdf.setDrawColor(RULE);
      pdf.setLineWidth(0.4);
      pdf.line(M, y - 9, M + total, y - 9);
    };
    draw(head, true, "#f1ede6");
    for (const r of rows) draw(r, false);
    if (totals) draw(totals, true);
    y += 10;
  };

  letterhead();
  text(`Shareholding pattern as on ${x.asOfLabel}`, 15, { bold: true });
  y += 2;
  text(
    `Equity and preference shares of ${lh.companyName}, by category of holder, as recorded in the company's register of members on the date above. Percentages of issued capital count preference shares as converted; fully diluted adds the ESOP pool and options.`,
    8.5,
    { color: MUTED },
  );
  y += 8;

  const p = x.pattern;
  table(
    ["Category of shareholder", "Holders", "Shares held", "% of issued", "% fully diluted"],
    p.rows.map((r) => [`${r.label}`, String(r.holders), num(r.issuedShares), pct(r.issuedPct), pct(r.fdPct)]),
    [0.46, 0.1, 0.16, 0.13, 0.15],
    1,
    ["Total", String(p.rows.reduce((s, r) => s + (r.category === "esop_pool" ? 0 : r.holders), 0)), num(p.totalIssued), "100.00%", "100.00%"],
  );

  if (x.holders.length > 0) {
    ensure(40);
    text("Shareholders", 11, { bold: true });
    y += 4;
    table(
      ["Name of shareholder", "Category", "Shares held", "% of issued", "% fully diluted"],
      x.holders.map((h) => [h.name, HOLDER_TYPE[h.category] ?? h.category, num(h.issuedShares), pct(h.issuedPct), pct(h.fdPct)]),
      [0.4, 0.18, 0.14, 0.13, 0.15],
      2,
    );
  }
  if (p.unknownResidence.length > 0) {
    text(`Residence not recorded for ${p.unknownResidence.length} holder(s); counted as resident.`, 8, { color: MUTED });
  }

  // Certification and board signature blocks.
  ensure(120);
  y += 6;
  text("Certified that the above is a true and correct statement of the shareholding of the company as on the date stated.", 9);
  text(`For and on behalf of the Board of Directors of ${lh.companyName}`, 9, { bold: true });
  y += 10;
  const cols = 2;
  const colW = (W - M * 2 - 24) / cols;
  const blockH = 92;
  for (let i = 0; i < x.signatories.length; i += cols) {
    ensure(blockH + 10);
    for (let c = 0; c < cols && i + c < x.signatories.length; c++) {
      const s = x.signatories[i + c]!;
      const bx = M + c * (colW + 24);
      pdf.setDrawColor("#9a9388");
      pdf.setLineWidth(0.6);
      pdf.line(bx, y + 36, bx + colW, y + 36);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(9);
      pdf.setTextColor(INK);
      pdf.text(pdfSafe(s.name || "Name:"), bx, y + 50);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(MUTED);
      pdf.text(pdfSafe(s.designation), bx, y + 61);
      pdf.text(pdfSafe(s.din ? `DIN ${s.din}` : "DIN:"), bx, y + 72);
    }
    y += blockH;
  }
  ensure(30);
  text(`Place: ____________________     Date: ${x.asOfLabel}`, 8.5, { color: MUTED });

  // Footer on every page: export reference that matches the audit trail entry.
  const pages = pdf.getNumberOfPages();
  for (let pg = 1; pg <= pages; pg++) {
    pdf.setPage(pg);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7);
    pdf.setTextColor(MUTED);
    pdf.text(
      pdfSafe(`Export ${x.exportRef} - generated ${new Date(x.generatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST - recorded in the Stakethread audit trail`),
      M,
      H - 30,
    );
    pdf.text(`Page ${pg} of ${pages}`, W - M, H - 30, { align: "right" });
  }
  return pdf.output("blob");
}
