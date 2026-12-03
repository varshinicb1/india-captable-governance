import { parseCompAllowlist } from "@/lib/billing/comp-allowlist";

/**
 * Platform operators who may publish a government due-date extension for every company on Stakethread.
 * PLATFORM_ADMIN_EMAILS (falls back to BILLING_COMP_EMAILS, the verified owners' list). The email must be verified.
 */
export function isPlatformAdmin(user: { email: string; emailVerifiedAt?: Date | string | null }): boolean {
  if (!user.emailVerifiedAt) return false;
  const list = parseCompAllowlist(process.env.PLATFORM_ADMIN_EMAILS || process.env.BILLING_COMP_EMAILS);
  return list.has(user.email.trim().toLowerCase());
}
