/**
 * The firm's page and the cap table page each have five tabs. A tab with more than one screen shows them as plain
 * links under it. Links elsewhere name the screen (?tab=dsc), so those names stay as they are.
 */
export interface TabGroup {
  label: string;
  tabs: { id: string; label: string }[];
}

export const PRACTICE_TABS: TabGroup[] = [
  { label: "Clients", tabs: [{ id: "clients", label: "All clients" }, { id: "onboard", label: "Add clients" }, { id: "portals", label: "Client portals" }] },
  {
    label: "Work",
    tabs: [
      { id: "draft", label: "Resolutions" },
      { id: "certs", label: "Certificates" },
      { id: "udin", label: "UDIN log" },
      { id: "dsc", label: "DSC and KYC" },
      { id: "mca", label: "MCA data" },
    ],
  },
  { label: "Requests", tabs: [{ id: "requests", label: "Document requests" }] },
  { label: "Team", tabs: [{ id: "workload", label: "Team workload" }] },
  { label: "Settings", tabs: [{ id: "brand", label: "Branding and referrals" }, { id: "auto", label: "Automations" }, { id: "fees", label: "Fees" }] },
];

export const CAP_TABLE_TABS: TabGroup[] = [
  { label: "Cap table", tabs: [{ id: "captable", label: "Holdings" }, { id: "registers", label: "Registers" }] },
  { label: "Plan", tabs: [{ id: "round", label: "Next round" }, { id: "waterfall", label: "Exit payouts" }, { id: "equity", label: "Equity tools" }] },
  { label: "Filings", tabs: [{ id: "filings", label: "MCA and RBI forms" }, { id: "drafts", label: "Secretarial drafts" }] },
  { label: "Share", tabs: [{ id: "dataroom", label: "Data room" }, { id: "agreements", label: "Agreements" }] },
  { label: "Reports", tabs: [{ id: "reports", label: "Reports" }, { id: "privacy", label: "Privacy and export" }] },
];

/** The groups without the screens this person or company doesn't have. A group with none left goes too. */
export const groupsWithout = (groups: TabGroup[], hidden: ReadonlySet<string>): TabGroup[] =>
  groups.map((g) => ({ ...g, tabs: g.tabs.filter((t) => !hidden.has(t.id)) })).filter((g) => g.tabs.length > 0);

export const hasTab = (groups: TabGroup[], id: string | null | undefined): boolean => groups.some((g) => g.tabs.some((t) => t.id === id));
