/**
 * Board pack and statutory registers book as PDFs, built in the browser with a lazily loaded jsPDF so
 * nothing here adds to the server Worker. Plain, print-friendly layout: title, simple tables, page numbers.
 */
import type { CapTable } from "@/lib/domain/captable";
import type { FilingPack } from "@/lib/filings/packs";
import type { Registers } from "@/lib/registers/registers";
import type { ShareholdingPattern } from "./shareholding";

type JsPdf = InstanceType<(typeof import("jspdf"))["jsPDF"]>;

export interface PdfCompany {
  name: string;
  cin: string;
  city?: string;
  state?: string;
}

/** jsPDF's built-in fonts are Latin-1 only. */
export function pdfSafe(s: string): string {
  return String(s ?? "")
    .replace(/₹\s?/g, "Rs. ")
    .replace(/[‐-‒–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[•·]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, "");
}

const num = (n: number) => Math.round(n).toLocaleString("en-IN");
const pct = (f: number) => `${(f * 100).toFixed(2)}%`;
const inr = (n: number) => `Rs. ${num(n)}`;

class Doc {
  pdf: JsPdf;
  W: number;
  H: number;
  M = 48;
  y = 0;
  constructor(
    pdf: JsPdf,
    private company: PdfCompany,
    private title: string,
    private stamp?: string,
  ) {
    this.pdf = pdf;
    this.W = pdf.internal.pageSize.getWidth();
    this.H = pdf.internal.pageSize.getHeight();
    this.header();
  }
  header() {
    const { pdf, M, W } = this;
    pdf.setTextColor("#1d1b18");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.text(pdfSafe(this.company.name), M, 44);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor("#6b665e");
    pdf.text(pdfSafe(`CIN ${this.company.cin}${this.company.city ? ` - ${this.company.city}, ${this.company.state ?? ""}` : ""}`), M, 56);
    pdf.text(pdfSafe(this.title), W - M, 44, { align: "right" });
    pdf.setDrawColor("#c9c2b6");
    pdf.setLineWidth(0.6);
    pdf.line(M, 64, W - M, 64);
    this.y = 88;
  }
  ensure(space: number) {
    if (this.y + space > this.H - 70) {
      this.pdf.addPage();
      this.header();
    }
  }
  h1(text: string) {
    this.ensure(40);
    this.pdf.setFont("helvetica", "bold");
    this.pdf.setFontSize(16);
    this.pdf.setTextColor("#1d1b18");
    this.pdf.text(pdfSafe(text), this.M, this.y);
    this.y += 24;
  }
  h2(text: string) {
    this.ensure(36);
    this.pdf.setFont("helvetica", "bold");
    this.pdf.setFontSize(11);
    this.pdf.setTextColor("#1d1b18");
    this.pdf.text(pdfSafe(text), this.M, this.y);
    this.y += 16;
  }
  para(text: string, size = 9, color = "#3d3a35") {
    this.pdf.setFont("helvetica", "normal");
    this.pdf.setFontSize(size);
    this.pdf.setTextColor(color);
    const lines = this.pdf.splitTextToSize(pdfSafe(text), this.W - this.M * 2) as string[];
    for (const l of lines) {
      this.ensure(size + 4);
      this.pdf.text(l, this.M, this.y);
      this.y += size + 4;
    }
    this.y += 4;
  }
  /** Simple table: widths are fractions of the text width; columns after the first are right-aligned when numeric. */
  table(head: string[], rows: (string | number)[][], widths: number[], opts: { numericFrom?: number; totals?: (string | number)[] } = {}) {
    const { pdf, M } = this;
    const total = this.W - M * 2;
    const xs: number[] = [];
    let acc = M;
    for (const w of widths) {
      xs.push(acc);
      acc += w * total;
    }
    const right = (i: number) => opts.numericFrom !== undefined && i >= opts.numericFrom;
    const drawRow = (cells: (string | number)[], bold: boolean, fill?: string) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      pdf.setFontSize(8);
      const wrapped = cells.map((c, i) => pdf.splitTextToSize(pdfSafe(String(c ?? "")), widths[i]! * total - 6) as string[]);
      const h = Math.max(...wrapped.map((w) => w.length)) * 10 + 6;
      this.ensure(h + 2);
      if (fill) {
        pdf.setFillColor(fill);
        pdf.rect(M, this.y - 9, total, h, "F");
      }
      pdf.setTextColor("#1d1b18");
      wrapped.forEach((lines, i) => {
        lines.forEach((l, k) => {
          const x = right(i) ? xs[i]! + widths[i]! * total - 3 : xs[i]! + 3;
          pdf.text(l, x, this.y + k * 10, right(i) ? { align: "right" } : undefined);
        });
      });
      this.y += h;
      pdf.setDrawColor("#e3ddd2");
      pdf.setLineWidth(0.4);
      pdf.line(M, this.y - 8, M + total, this.y - 8);
    };
    drawRow(head, true, "#f1ede6");
    for (const r of rows) drawRow(r, false);
    if (opts.totals) drawRow(opts.totals, true);
    this.y += 8;
  }
  finish(footerNote: string) {
    const { pdf, M, W, H } = this;
    const pages = pdf.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      pdf.setPage(p);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.5);
      pdf.setTextColor("#6b665e");
      pdf.text(pdfSafe(footerNote), M, H - 30);
      pdf.text(`Page ${p} of ${pages}`, W - M, H - 30, { align: "right" });
      if (this.stamp) {
        // Certified-copy stamp box at the foot of every page, for signature and seal.
        pdf.setDrawColor("#8a2b2b");
        pdf.setLineWidth(1);
        pdf.roundedRect(W - M - 190, H - 118, 190, 70, 6, 6);
        pdf.setTextColor("#8a2b2b");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(9);
        pdf.text(pdfSafe(this.stamp), W - M - 95, H - 102, { align: "center" });
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7);
        pdf.text(pdfSafe(`For ${this.company.name}`), W - M - 95, H - 90, { align: "center", maxWidth: 180 });
        pdf.text("Director / Company Secretary", W - M - 95, H - 56, { align: "center" });
      }
    }
    return pdf.output("blob");
  }
}

async function newPdf(): Promise<JsPdf> {
  const { jsPDF } = await import("jspdf");
  return new jsPDF({ unit: "pt", format: "a4" });
}

export interface BoardPackInput {
  company: PdfCompany;
  asOf: string;
  meetingLabel: string;
  cap: CapTable;
  pattern: ShareholdingPattern;
  filings: FilingPack[];
  kpis: { label: string; value: string }[];
  dataRoom: { activeLinks: number; openQuestions: number | null };
}

export async function buildBoardPackPdf(input: BoardPackInput): Promise<Blob> {
  const d = new Doc(await newPdf(), input.company, `Board pack - ${input.asOf}`);
  d.h1(`Board pack: ${input.meetingLabel}`);
  d.para(`Prepared ${input.asOf} from the company's records in Stakethread. Figures are as recorded; verify before relying on them.`, 8.5, "#6b665e");

  d.h2("1. Key numbers");
  d.table(
    ["Measure", "Value"],
    input.kpis.map((k) => [k.label, k.value]),
    [0.6, 0.4],
    { numericFrom: 1 },
  );

  d.h2("2. Cap table (fully diluted)");
  const holders = input.cap.holdings.slice(0, 25);
  d.table(
    ["Holder", "Type", "Issued shares", "Fully diluted", "FD %"],
    holders.map((h) => [h.holder, h.holderType, num(h.issuedShares), num(h.fdShares), `${h.fdPct.toFixed(2)}%`]),
    [0.38, 0.14, 0.17, 0.17, 0.14],
    { numericFrom: 2, totals: ["Total", "", num(input.cap.totalIssued), num(input.cap.totalFd), "100.00%"] },
  );
  if (input.cap.holdings.length > holders.length) d.para(`${input.cap.holdings.length - holders.length} smaller holders are not listed; see the Excel cap table.`, 8);
  if (input.cap.unconvertedNotes.length) {
    d.para(`Convertible notes outstanding: ${inr(input.cap.unconvertedNotesInr)} across ${input.cap.unconvertedNotes.length} instrument(s), not in the fully diluted count until they convert.`, 8.5);
  }

  d.h2("3. Shareholding pattern");
  d.table(
    ["Category", "Holders", "Issued %", "Fully diluted %"],
    input.pattern.rows.map((r) => [r.label, r.holders, pct(r.issuedPct), pct(r.fdPct)]),
    [0.52, 0.14, 0.17, 0.17],
    { numericFrom: 1 },
  );

  d.h2("4. Compliance status");
  const open = input.filings.filter((f) => f.status !== "filed");
  const filed = input.filings.filter((f) => f.status === "filed");
  if (open.length === 0) d.para("No open filings recorded.");
  else
    d.table(
      ["Form", "What", "Due", "Status"],
      open.map((f) => [
        f.form,
        f.title,
        f.dueDate ? `${f.dueDate}${f.daysLeft !== null ? (f.daysLeft < 0 ? ` (${-f.daysLeft} days late)` : ` (${f.daysLeft} days)`) : ""}` : "-",
        f.urgency === "overdue" ? "OVERDUE" : f.status === "prepared" ? "Prepared" : "To prepare",
      ]),
      [0.13, 0.45, 0.25, 0.17],
    );
  if (filed.length) d.para(`Filed: ${filed.map((f) => `${f.form}${f.srn ? ` (SRN ${f.srn})` : ""}`).join(", ")}.`, 8.5);

  d.h2("5. Data room");
  d.para(
    `${input.dataRoom.activeLinks} active share link(s).${input.dataRoom.openQuestions !== null ? ` ${input.dataRoom.openQuestions} investor question(s) waiting for an answer.` : ""}`,
  );

  d.h2("6. Matters for the board");
  d.para("Space for the agenda items, approvals sought and resolutions to be passed at this meeting.");
  d.y += 60;
  return d.finish(`${input.company.name} - board pack - confidential`);
}

export async function buildRegistersBookPdf(input: { company: PdfCompany; asOf: string; registers: Registers; certify: boolean }): Promise<Blob> {
  const r = input.registers;
  const d = new Doc(await newPdf(), input.company, `Statutory registers - ${input.asOf}`, input.certify ? "CERTIFIED TRUE COPY" : undefined);
  d.h1("Statutory registers");
  d.para(
    `Maintained under the Companies Act, 2013. Built from ${r.eventCount} ledger entries; position as of ${input.asOf}. Each page carries the company's certification block for signature and seal.`,
    8.5,
    "#6b665e",
  );

  d.h2("Register of members (MGT-1)");
  d.table(
    ["Folio", "Name", "Category", "Class", "Shares", "Distinctive nos.", "Member since", "Ceased"],
    r.members.flatMap((m) =>
      (m.holdings.length ? m.holdings : [{ kind: "equity", series: "", shares: 0, nominalValueInr: 0, distinctive: "" }]).map((h, i) => [
        i === 0 ? m.folio : "",
        i === 0 ? m.name : "",
        i === 0 ? m.category : "",
        h.kind === "equity" ? "Equity" : `CCPS ${h.series}`,
        num(h.shares),
        h.distinctive,
        i === 0 ? m.becameMemberOn : "",
        i === 0 ? (m.ceasedOn ?? "") : "",
      ]),
    ),
    [0.07, 0.2, 0.1, 0.12, 0.1, 0.19, 0.11, 0.11],
    { numericFrom: 4 },
  );

  d.h2("Register of allotments");
  d.table(
    ["Date", "Allottee", "Class", "Quantity", "Price", "Amount", "Distinctive nos."],
    r.allotments.map((a) => [a.date, a.allottee, a.kind === "equity" ? "Equity" : `${a.kind.toUpperCase()} ${a.series}`, num(a.quantity), num(a.pricePerUnit), num(a.amountInr), a.distinctive]),
    [0.11, 0.24, 0.14, 0.11, 0.1, 0.13, 0.17],
    { numericFrom: 3 },
  );

  d.h2("Register of transfers (SH-4)");
  if (r.transfers.length === 0) d.para("No transfers recorded.");
  else
    d.table(
      ["Date", "Transferor", "Transferee", "Class", "Quantity", "Price", "Distinctive nos."],
      r.transfers.map((t) => [t.date, t.transferor, t.transferee, t.kind === "equity" ? "Equity" : `${t.kind.toUpperCase()} ${t.series}`, num(t.quantity), num(t.pricePerUnit), t.distinctive]),
      [0.11, 0.18, 0.18, 0.13, 0.11, 0.1, 0.19],
      { numericFrom: 4 },
    );

  d.h2("Register of employee stock options (SH-6)");
  if (r.esop.grants.length === 0) d.para("No option grants recorded.");
  else
    d.table(
      ["Grantee", "Scheme", "Grant date", "Granted", "Vested", "Exercised", "Lapsed", "Exercise price"],
      r.esop.grants.map((g) => [g.grantee, g.scheme, g.grantDate, num(g.granted), num(g.vested), num(g.exercised), num(g.lapsed), num(g.exercisePriceInr)]),
      [0.2, 0.14, 0.12, 0.11, 0.1, 0.11, 0.1, 0.12],
      { numericFrom: 3 },
    );

  d.h2("Register of debentures and other securities (MGT-2)");
  if (r.otherSecurities.length === 0) d.para("No debentures or other securities recorded.");
  else
    d.table(
      ["Holder", "Instrument", "Series", "Allotted on", "Principal", "Status"],
      r.otherSecurities.map((o) => [o.holder, o.kind.toUpperCase(), o.series, o.allottedOn, num(o.principalInr), o.status]),
      [0.26, 0.13, 0.16, 0.13, 0.16, 0.16],
      { numericFrom: 4 },
    );

  return d.finish(`${input.company.name} - statutory registers - ${input.asOf}`);
}
