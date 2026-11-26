const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

export interface CsrfCheckResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Same-origin CSRF protection for mutating API endpoints.
 * Rejects cross-origin browser requests (`Origin` or `Referer` mismatching request host) with HTTP 403.
 */
export function verifyCsrfOrigin(req: Pick<Request, "method" | "headers" | "url">): CsrfCheckResult {
  const method = req.method.toUpperCase();
  if (!MUTATING_METHODS.has(method)) return { allowed: true };

  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  const secFetchSite = req.headers.get("sec-fetch-site");

  // Explicitly block cross-site fetch metadata when present
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "same-site" && secFetchSite !== "none") {
    return { allowed: false, reason: `Blocked cross-site request (Sec-Fetch-Site: ${secFetchSite})` };
  }

  // Determine expected host from forwarded host, Host header, or URL
  const expectedHost = (
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    (() => {
      try {
        return new URL(req.url).host;
      } catch {
        return "";
      }
    })()
  )
    .split(",")[0]!
    .trim()
    .toLowerCase();

  if (!expectedHost) return { allowed: true };

  if (origin) {
    if (origin === "null") {
      return { allowed: false, reason: "Blocked null Origin on mutating request" };
    }
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== expectedHost) {
        return { allowed: false, reason: `Origin host (${originHost}) does not match target host (${expectedHost})` };
      }
      return { allowed: true };
    } catch {
      return { allowed: false, reason: "Malformed Origin header" };
    }
  }

  if (referer) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      if (refHost !== expectedHost) {
        return { allowed: false, reason: `Referer host (${refHost}) does not match target host (${expectedHost})` };
      }
    } catch {
      return { allowed: false, reason: "Malformed Referer header" };
    }
  }

  // Same-origin non-browser clients (curl/tests without Origin) pass
  return { allowed: true };
}
