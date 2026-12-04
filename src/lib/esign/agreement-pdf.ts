/**
 * The agreement text as a plain A4 PDF, for sending to Leegality when the company has not attached its
 * own final PDF. Built in the browser with a lazily loaded jsPDF (nothing added to the Worker). Leegality
 * places the signatures; this file only carries the text, the parties and a page footer.
 */
import { pdfSafe } from "@/lib/reports/pdf";

type JsPdf = InstanceType<(typeof import("jspdf"))["jsPDF"]>;

export async function buildAgreementPdf(x: { title: string; body: string; companyName: string; signers: Array<{ name: string; role: string }> }): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf: JsPdf = new jsPDF({ unit: "pt", format: "a4" });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 56;
  let y = M;

  const ensure = (h: number) => {
    if (y + h > H - M) {
      pdf.addPage();
      y = M;
    }
  };

  pdf.setFont("helvetica", "bold").setFontSize(15).setTextColor("#1d1b18");
  for (const line of pdf.splitTextToSize(pdfSafe(x.title), W - 2 * M) as string[]) {
    pdf.text(line, M, y);
    y += 20;
  }
  pdf.setFont("helvetica", "normal").setFontSize(9).setTextColor("#6b665e");
  pdf.text(pdfSafe(x.companyName), M, y);
  y += 22;

  pdf.setFontSize(10.5).setTextColor("#1d1b18");
  for (const para of pdfSafe(x.body).split(/\n/)) {
    if (!para.trim()) {
      y += 8;
      continue;
    }
    const heading = /^[A-Z0-9 '().,-]{6,}$/.test(para.trim()) && para.trim() === para.trim().toUpperCase();
    pdf.setFont("helvetica", heading ? "bold" : "normal");
    for (const line of pdf.splitTextToSize(para, W - 2 * M) as string[]) {
      ensure(15);
      pdf.text(line, M, y);
      y += 15;
    }
  }

  // Party list for the signature page; Leegality adds the signatures themselves.
  ensure(40 + x.signers.length * 18);
  y += 18;
  pdf.setFont("helvetica", "bold").text("Signed by the parties electronically:", M, y);
  y += 18;
  pdf.setFont("helvetica", "normal");
  for (const s of x.signers) {
    ensure(18);
    pdf.text(pdfSafe(`${s.name} (${s.role})`), M, y);
    y += 18;
  }

  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "normal").setFontSize(8).setTextColor("#6b665e");
    pdf.text(pdfSafe(`${x.title} - page ${i} of ${pages}`), M, H - 28);
  }
  return pdf.output("blob");
}

export async function blobToBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
