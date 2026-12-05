import { GST_REGISTERED } from "@/lib/legal/company";

/** Shared by the FAQ section and its FAQPage JSON-LD, so the two never drift. */
export const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "Does Stakethread replace my CA or company secretary?",
    a: "No. It does the record-keeping and the assembly so your CA or CS can spend their time reviewing, not retyping. Every draft and filing pack is prepared for a qualified professional to check before anything is filed.",
  },
  {
    q: "Can I bring my existing cap table?",
    a: "Yes. Upload it as Excel or CSV, or start from our template. Stakethread maps your columns, flags rows that don't reconcile, and shows a preview before anything is saved.",
  },
  {
    q: "Which forms and registers does it prepare?",
    a: "Packs for PAS-3, SH-7, MGT-14 and FC-GPR, plus the register of members (MGT-1), the ESOP register (SH-6), MBP-2, MBP-4 and the register of directors and KMP. Board resolutions and 20-odd India and US templates are included.",
  },
  {
    q: "We have a Delaware parent and an Indian subsidiary. Does that work?",
    a: "Yes. Each entity keeps its own identifiers, currency and governing law, and you switch between them from the top bar. Delaware written consents and §83(b) packets sit alongside the Indian registers.",
  },
  {
    q: "How much does it cost?",
    a: `Every workspace gets 3 days free with every feature, no card needed. After that, one company starts at ₹399 a month, groups of companies at ₹999 a month, and CA and CS firms at ₹1,499 a month for 5 client companies. ${GST_REGISTERED ? "Prices are in rupees plus 18% GST, with a GST invoice for every payment." : "Prices are in rupees, with an invoice for every payment."} See the pricing page for details.`,
  },
  {
    q: "How is our data protected?",
    a: "Sign-in supports authenticator-app two-factor and Google. Sensitive notes and documents are encrypted at rest, access is role-based, and every change is written to a hash-chained audit trail.",
  },
];
