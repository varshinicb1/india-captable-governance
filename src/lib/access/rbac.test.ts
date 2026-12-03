import { describe, expect, it } from "vitest";
import {
  canAssignCompanyRole,
  canAssignOrgRole,
  canManageOrgMember,
  companyPermissions,
  effectivePermissions,
  orgPermissions,
  PERMISSIONS,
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
