/** Org structure: people, roles, reporting lines and who may sign what. Shared by server and client. */

export type OrgRole =
  | "director"
  | "independent-director"
  | "nominee-director"
  | "kmp"
  | "company-secretary"
  | "cfo"
  | "manager"
  | "employee"
  | "advisor"
  | "consultant";

export const ORG_ROLE_LABELS: Record<OrgRole, string> = {
  director: "Director",
  "independent-director": "Independent director",
  "nominee-director": "Nominee director",
  kmp: "Key managerial person",
  "company-secretary": "Company secretary",
  cfo: "Chief financial officer",
  manager: "Manager",
  employee: "Employee",
  advisor: "Advisor",
  consultant: "Consultant",
};

export const DIRECTOR_ROLES: OrgRole[] = ["director", "independent-director", "nominee-director"];

export type SigningScope = "all" | "banking" | "contracts" | "hr" | "statutory" | "tax";

export const SIGNING_SCOPE_LABELS: Record<SigningScope, string> = {
  all: "Everything",
  banking: "Bank and payments",
  contracts: "Contracts and NDAs",
  hr: "Offers and HR letters",
  statutory: "MCA and ROC filings",
  tax: "GST and income tax",
};

export interface OrgMember {
  id: string;
  companyId: string;
  fullName: string;
  designation: string;
  role: OrgRole;
  department: string;
  email: string;
  phone: string;
  din: string;
  pan: string;
  address: string;
  reportsTo: string | null;
  isSignatory: boolean;
  signingScopes: SigningScope[];
  /** Max amount this person may sign alone, in rupees. 0 means no limit. */
  signingLimit: number;
  /** Sort order for the primary signatory (lowest wins). */
  signOrder: number;
  appointedOn: string;
  updatedAt: string;
}

export type OrgMemberInput = Omit<OrgMember, "id" | "companyId" | "updatedAt">;

export function isDirector(m: Pick<OrgMember, "role">): boolean {
  return DIRECTOR_ROLES.includes(m.role);
}

export function primarySignatory(members: OrgMember[], scope: SigningScope = "all"): OrgMember | null {
  const signers = members
    .filter((m) => m.isSignatory && (m.signingScopes.includes("all") || m.signingScopes.includes(scope)))
    .sort((a, b) => a.signOrder - b.signOrder || a.fullName.localeCompare(b.fullName));
  return signers[0] ?? null;
}

export interface OrgTreeNode {
  member: OrgMember;
  children: OrgTreeNode[];
}

/** Build reporting trees. Members whose manager is missing (or who form a loop) become roots. */
export function buildOrgTree(members: OrgMember[]): OrgTreeNode[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  const nodes = new Map(members.map((m) => [m.id, { member: m, children: [] as OrgTreeNode[] }]));
  const roots: OrgTreeNode[] = [];
  for (const m of members) {
    const node = nodes.get(m.id)!;
    // Walk up to detect cycles.
    let cur = m.reportsTo ? byId.get(m.reportsTo) : undefined;
    let loops = false;
    const seen = new Set([m.id]);
    while (cur) {
      if (seen.has(cur.id)) {
        loops = true;
        break;
      }
      seen.add(cur.id);
      cur = cur.reportsTo ? byId.get(cur.reportsTo) : undefined;
    }
    const parent = !loops && m.reportsTo ? nodes.get(m.reportsTo) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sortRec = (list: OrgTreeNode[]) => {
    list.sort((a, b) => a.member.signOrder - b.member.signOrder || a.member.fullName.localeCompare(b.member.fullName));
    list.forEach((n) => sortRec(n.children));
  };
  sortRec(roots);
  return roots;
}

/** Would setting `memberId` to report to `managerId` create a loop? */
export function createsCycle(members: OrgMember[], memberId: string, managerId: string | null): boolean {
  if (!managerId) return false;
  if (managerId === memberId) return true;
  const byId = new Map(members.map((m) => [m.id, m]));
  let cur = byId.get(managerId);
  const seen = new Set<string>();
  while (cur) {
    if (cur.id === memberId) return true;
    if (seen.has(cur.id)) return false;
    seen.add(cur.id);
    cur = cur.reportsTo ? byId.get(cur.reportsTo) : undefined;
  }
  return false;
}
