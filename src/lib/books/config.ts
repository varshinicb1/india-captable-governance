/**
 * Settings for the books link with MyCA (contract: "Books link v1"). Nothing works until the address and the signing
 * key are both set, and even then each company has its own switch, which starts off (see store.ts).
 */

/** The only issuer MyCA accepts, whatever address this copy of the app runs on. */
export const PASS_ISSUER = "https://stakethread.mldynamic.com";
export const PASS_AUDIENCE = "myca-link";
export const PASS_TTL_SEC = 60;
/** The longest a page waits for the books, second try included. */
export const MYCA_TIMEOUT_MS = 4_000;
/** Saving setup or consent may take longer: giving up halfway would leave the person guessing. */
export const MYCA_SAVE_TIMEOUT_MS = 8_000;

const env = (name: string) => process.env[name]?.trim() ?? "";

/** MyCA's address: https, or plain http on this machine for tests and local previews. */
export function mycaBaseUrl(): string | null {
  try {
    const u = new URL(env("MYCA_API_URL"));
    const local = u.hostname === "127.0.0.1" || u.hostname === "localhost";
    return u.protocol === "https:" || (u.protocol === "http:" && local) ? u.origin : null;
  } catch {
    return null;
  }
}

/** PKCS#8 PEM. `\n` written as two characters is accepted, since secrets are often stored on one line. */
export function linkKeys(): { current: string | null; next: string | null } {
  const pem = (name: string) => env(name).replaceAll("\\n", "\n") || null;
  return { current: pem("MYCA_LINK_PRIVATE_KEY"), next: pem("MYCA_LINK_NEXT_KEY") };
}

export function booksConfigured(): boolean {
  return mycaBaseUrl() !== null && linkKeys().current !== null;
}

/** MyCA's privacy notice: where to read it, and the version a person agrees to. Null until MyCA supplies both. */
export function mycaNotice(): { url: string; version: string; document: string } | null {
  const url = env("MYCA_PRIVACY_NOTICE_URL");
  const version = env("MYCA_PRIVACY_NOTICE_VERSION");
  return /^https:\/\//.test(url) && version ? { url, version, document: env("MYCA_PRIVACY_NOTICE_DOCUMENT") || "privacy" } : null;
}
