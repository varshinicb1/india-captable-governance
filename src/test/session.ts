import { POST as login } from "@/app/api/auth/login/route";
import { SESSION_COOKIE_NAME } from "@/lib/security/auth";

export const SEED_EMAIL = "cs.lead@sutraledger.demo";
export const SEED_PASSWORD = "DemoSecure#2026";

/** Pulls `name=value` for one cookie out of a response's Set-Cookie headers. */
export function readCookie(res: Response, name: string): string | null {
  const all = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie") ?? ""];
  for (const c of all) {
    const first = c.split(";")[0] ?? "";
    if (first.startsWith(`${name}=`) && first.length > name.length + 1) return first;
  }
  return null;
}

/** Signs in through the real login route and returns the session cookie to send with later requests. */
export async function signIn(email = SEED_EMAIL, password = SEED_PASSWORD): Promise<string> {
  const res = await login(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` },
      body: JSON.stringify({ email, password }),
    }),
  );
  const cookie = readCookie(res, SESSION_COOKIE_NAME);
  if (!res.ok || !cookie) throw new Error(`Sign-in failed for ${email}: ${res.status} ${await res.text()}`);
  return cookie;
}

/** A Request factory that carries the given session cookie. */
export function requester(cookie: string) {
  return (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("cookie", cookie);
    return new Request(url, { ...init, headers });
  };
}
