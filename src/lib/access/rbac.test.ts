import { describe, expect, it } from "vitest";
import {
  canAssignCompanyRole,
  canAssignOrgRole,
  canManageOrgMember,
  companyPermissions,
  effectivePermissions,
  orgPermissions,
  PERMISSIONS,
  canUseArea,
  COMPANY_ROLES,
  ORG_ROLES,
  ORG_ROLE_LABELS,
  COMPANY_ROLE_LABELS,
} from "./rbac";

describe("RBAC matrix", () => {
  it("gives owners every permission", () => {
    expect(orgPermissions("owner").size).toBe(PERMISSIONS.length);
  });

  it("keeps billing management with owners and billing admins only", () => {
    expect(orgPermissions("owner").has("billing:manage")).toBe(true);
    expect(orgPermissions("billing_admin").has("billing:manage")).toBe(true);
    expect(orgPermissions("admin").has("billing:manage")).toBe(false);
    expect(orgPermissions("admin").has("billing:read")).toBe(true);
    expect(orgPermissions("professional").has("billing:read")).toBe(false);
    expect(companyPermissions("company_admin").has("billing:read")).toBe(false);
  });

  it("stops billing admins from touching company data", () => {
    const p = orgPermissions("billing_admin");
    expect(p.has("captable:read")).toBe(false);
    expect(p.has("documents:read")).toBe(false);
  });

  it("makes viewers, investors and auditors read-only", () => {
    for (const p of [orgPermissions("viewer"), companyPermissions("investor"), companyPermissions("auditor")]) {
      expect(p.has("captable:write")).toBe(false);
      expect(p.has("documents:write")).toBe(false);
      expect(p.has("drafts:write")).toBe(false);
      expect(p.has("links:manage")).toBe(false);
    }
  });

  it("limits employees to their own holdings", () => {
    const p = companyPermissions("employee");
    expect(p.has("holdings:read_own")).toBe(true);
    expect(p.has("captable:read")).toBe(false);
    expect(p.has("documents:read")).toBe(false);
  });

  it("never lets a company role grant organisation-only permissions", () => {
    const p = companyPermissions("company_admin");
    for (const perm of ["org:update", "org:delete", "company:create", "company:delete", "drafts:review"] as const) {
      expect(p.has(perm)).toBe(false);
    }
  });

  it("combines organisation and company roles", () => {
    const p = effectivePermissions({ orgRole: "viewer", companyRole: "founder" });
    expect(p.has("captable:write")).toBe(true);
    expect(p.has("filings:read")).toBe(true);
    expect(effectivePermissions({}).size).toBe(0);
  });

  it("ignores unknown role strings", () => {
    // Legacy values like "ca_cs" in old data must not grant anything.
    expect(orgPermissions("ca_cs" as never).size).toBe(0);
    expect(companyPermissions("superuser" as never).size).toBe(0);
  });
});

describe("role assignment rules", () => {
  it("never grants ownership through invites or role changes", () => {
    expect(canAssignOrgRole("owner", "owner")).toBe(false);
  });

  it("lets admins assign roles below admin only", () => {
    expect(canAssignOrgRole("admin", "professional")).toBe(true);
    expect(canAssignOrgRole("admin", "billing_admin")).toBe(true);
    expect(canAssignOrgRole("admin", "admin")).toBe(false);
    expect(canManageOrgMember("admin", "admin")).toBe(false);
    expect(canManageOrgMember("admin", "viewer")).toBe(true);
  });

  it("does not let professionals or viewers manage the organisation", () => {
    expect(canAssignOrgRole("professional", "viewer")).toBe(false);
    expect(canAssignOrgRole("viewer", "viewer")).toBe(false);
    expect(canManageOrgMember("professional", "viewer")).toBe(false);
  });

  it("protects owners from removal by anyone", () => {
    expect(canManageOrgMember("owner", "owner")).toBe(false);
  });

  it("lets company admins assign company roles but not investors", () => {
    expect(canAssignCompanyRole({ companyRole: "company_admin" }, "investor")).toBe(true);
    expect(canAssignCompanyRole({ companyRole: "investor" }, "investor")).toBe(false);
    expect(canAssignCompanyRole({ companyRole: "founder" }, "employee")).toBe(false);
    expect(canAssignCompanyRole({ orgRole: "professional" }, "company_admin")).toBe(true);
    expect(canAssignCompanyRole({ orgRole: "viewer" }, "employee")).toBe(false);
  });
});

describe("department roles", () => {
  it("keeps each department inside its own area", () => {
    const hr = orgPermissions("hr");
    expect(canUseArea(hr, "hr", "write")).toBe(true);
    expect(canUseArea(hr, "finance")).toBe(false);
    expect(canUseArea(hr, "legal")).toBe(false);
    expect(hr.has("captable:read")).toBe(false);

    const fin = orgPermissions("finance");
    expect(canUseArea(fin, "finance", "write")).toBe(true);
    expect(canUseArea(fin, "hr")).toBe(false);
    expect(fin.has("captable:write")).toBe(false);
    expect(fin.has("billing:manage")).toBe(false);

    const legal = orgPermissions("legal");
    expect(canUseArea(legal, "legal", "write")).toBe(true);
    expect(canUseArea(legal, "hr")).toBe(false);
    expect(canUseArea(legal, "finance")).toBe(false);

    const cs = orgPermissions("company_secretary");
    expect(canUseArea(cs, "secretarial", "write")).toBe(true);
    expect(cs.has("filings:write")).toBe(true);
    expect(canUseArea(cs, "hr")).toBe(false);
    expect(canUseArea(cs, "finance")).toBe(false);
  });

  it("lets owners, admins and CA/CS professionals into every area; viewers read board and legal work only", () => {
    for (const role of ["owner", "admin", "professional"] as const) {
      for (const area of ["hr", "finance", "legal", "secretarial"] as const) {
        expect(canUseArea(orgPermissions(role), area, "write")).toBe(true);
      }
    }
    // A read-only seat never sees payroll or the books unless given HR/Finance access per person.
    expect(canUseArea(orgPermissions("viewer"), "hr", "read")).toBe(false);
    expect(canUseArea(orgPermissions("viewer"), "finance", "read")).toBe(false);
    expect(canUseArea(orgPermissions("viewer"), "secretarial", "read")).toBe(true);
    expect(canUseArea(orgPermissions("viewer"), "legal", "read")).toBe(true);
    expect(canUseArea(orgPermissions("viewer"), "secretarial", "write")).toBe(false);
  });

  it("gives client portal users their own papers and filings, never the books or payroll", () => {
    const p = companyPermissions("client_user");
    expect(p.has("documents:write")).toBe(true);
    expect(p.has("filings:read")).toBe(true);
    expect(p.has("filings:write")).toBe(false);
    expect(p.has("captable:write")).toBe(false);
    expect(canUseArea(p, "finance")).toBe(false);
    expect(canUseArea(p, "hr")).toBe(false);
  });

  it("does not let department roles manage people or billing", () => {
    for (const role of ["hr", "finance", "legal", "company_secretary"] as const) {
      const p = orgPermissions(role);
      expect(p.has("members:invite")).toBe(false);
      expect(p.has("members:manage")).toBe(false);
      expect(p.has("billing:manage")).toBe(false);
      expect(p.has("org:delete")).toBe(false);
      expect(canAssignOrgRole(role, "viewer")).toBe(false);
    }
    expect(canAssignOrgRole("admin", "finance")).toBe(true);
  });

  it("describes every role in plain words", () => {
    for (const r of ORG_ROLES) expect(ORG_ROLE_LABELS[r].description.length).toBeGreaterThan(20);
    for (const r of COMPANY_ROLES) expect(COMPANY_ROLE_LABELS[r].description.length).toBeGreaterThan(20);
  });
});

describe("role guide", async () => {
  const { roleGuide } = await import("./role-guide");
  const byRole = Object.fromEntries(roleGuide().map((r) => [r.role, r.levels]));
  it("matches what the server enforces", () => {
    expect(byRole.owner!.billing).toBe("manage");
    expect(byRole.hr!.hr).toBe("edit");
    expect(byRole.hr!.finance).toBe("none");
    expect(byRole.finance!.finance).toBe("edit");
    expect(byRole.finance!.hr).toBe("none");
    expect(byRole.finance!.captable).toBe("view");
    expect(byRole.legal!.legal).toBe("edit");
    expect(byRole.company_secretary!.board).toBe("edit");
    expect(byRole.viewer!.finance).toBe("none");
    expect(byRole.employee!.captable).toBe("own");
    expect(byRole.auditor!.audit).toBe("view");
    expect(byRole.client_user!.documents).toBe("edit");
    expect(byRole.investor!.hr).toBe("none");
  });
});
