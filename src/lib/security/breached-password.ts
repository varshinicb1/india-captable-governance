import crypto from "node:crypto";

/**
 * Checks a new password against the Have I Been Pwned breach corpus using k-anonymity:
 * only the first 5 hex characters of the password's SHA-1 leave the server, never the
 * password or its full hash (OWASP ASVS 2.1.7, NIST SP 800-63B 5.1.1.2).
 *
 * Fails open: if the service is slow or down, sign-up and password changes still work and
 * the local policy (length, common words) still applies. Set BREACHED_PASSWORD_CHECK=off to
 * disable, for example in tests or air-gapped installs.
 */
const ENDPOINT = "https://api.pwnedpasswords.com/range/";
const TIMEOUT_MS = 2500;

export const BREACHED_PASSWORD_MESSAGE =
  "This password has appeared in a public data breach. Choose a different one.";

export async function isBreachedPassword(
  password: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if ((process.env.BREACHED_PASSWORD_CHECK ?? "").toLowerCase() === "off") return false;
  if (process.env.NODE_ENV === "test" && fetchImpl === fetch) return false;
  const sha1 = crypto.createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${ENDPOINT}${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "password-breach-check" },
      signal: ctrl.signal,
    });
    if (!res.ok) return false;
    const body = await res.text();
    for (const line of body.split("\n")) {
      const [hashSuffix, count] = line.trim().split(":");
      if (hashSuffix === suffix && Number(count) > 0) return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
