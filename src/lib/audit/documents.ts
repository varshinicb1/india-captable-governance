import type { Permission } from "@/lib/access/rbac";

/**
 * Documents the browser builds itself (PDF, Word, Excel, CSV) and that must still land on the audit
 * trail before the file is saved. Each kind says whose records it is built from and the permission the
 * person needs: the server checks it again, so a kind can't be used to write entries for a company
 * the caller can't see.
 *
 * Documents built on the server log themselves where they are made (shareholding pattern, agreements,
 * CA/CS certificates, investor SH-1, client portal files).
 */
export interface DocumentKind {
  label: string;
  scope: "company" | "organisation";
  permission: Permission;
}

export const DOCUMENT_KINDS = {
  cap_table_csv: { label: "Cap table (CSV)", scope: "company", permission: "captable:read" },
  cap_table_xlsx: { label: "Cap table (Excel)", scope: "company", permission: "captable:read" },
  board_pack: { label: "Board pack", scope: "company", permission: "captable:read" },
  registers_book: { label: "Statutory registers book", scope: "company", permission: "captable:read" },
  register_csv: { label: "Statutory register (CSV)", scope: "company", permission: "captable:read" },
  share_certificates: { label: "Share certificates (SH-1)", scope: "company", permission: "captable:read" },
  own_share_certificates: { label: "Own share certificates (SH-1)", scope: "company", permission: "holdings:read_own" },
  filing_pack: { label: "Filing pack table", scope: "company", permission: "filings:read" },
  secretarial_register: { label: "Secretarial register (CSV)", scope: "company", permission: "secretarial:read" },
  company_draft: { label: "Draft document", scope: "company", permission: "drafts:read" },
  letterhead: { label: "Letterhead", scope: "organisation", permission: "org:read" },
  studio_document: { label: "Document on letterhead", scope: "organisation", permission: "org:read" },
  template_document: { label: "Document from template", scope: "organisation", permission: "org:read" },
  company_kit: { label: "Company kit", scope: "organisation", permission: "org:read" },
  udin_log: { label: "UDIN log", scope: "organisation", permission: "org:read" },
  practice_status: { label: "Practice status report", scope: "organisation", permission: "company:read" },
  resolution_draft: { label: "Resolution draft", scope: "organisation", permission: "org:read" },
} as const satisfies Record<string, DocumentKind>;

export type DocumentKindId = keyof typeof DOCUMENT_KINDS;

export const DOCUMENT_FORMATS = ["pdf", "docx", "doc", "xlsx", "csv", "txt", "md", "zip", "png", "svg", "print"] as const;
export type DocumentFormat = (typeof DOCUMENT_FORMATS)[number];

export function isDocumentKind(v: string): v is DocumentKindId {
  return Object.prototype.hasOwnProperty.call(DOCUMENT_KINDS, v);
}
