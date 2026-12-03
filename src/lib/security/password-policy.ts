/**
 * Password rules shared by the server (register, reset, change) and the browser checklist, so the
 * checklist can never show "all good" for a password the server then rejects.
 *
 * This file must stay free of Node-only imports: it's bundled into client components.
 */

export const PASSWORD_MIN_LENGTH = 12;
/** Long enough for any password manager or passphrase; caps scrypt input so it can't be used to burn CPU. */
export const PASSWORD_MAX_LENGTH = 128;
/** Passphrases at least this long skip the upper/lower/number rule (NIST SP 800-63B favours length over composition). */
export const PASSPHRASE_LENGTH = 20;

export const PASSWORD_TOO_LONG_MESSAGE = `Use at most ${PASSWORD_MAX_LENGTH} characters.`;

const COMMON_PASSWORDS = ["password", "123456", "qwerty", "letmein", "welcome", "admin123", "iloveyou", "sutraledger", "stakethread"];

/**
 * Unicode-normalises a password (NFKC) so the same password typed on different keyboards (for
 * example "é" as one character on a laptop and as "e" + accent on a phone) is the same password.
 */
export function normalizePassword(password: string): string {
  return password.normalize("NFKC");
}

/** Length in characters as a person counts them (an emoji or accented letter is one). */
export function passwordLength(password: string): number {
  return Array.from(normalizePassword(password)).length;
}

export interface PasswordRule {
  id: "length" | "mixedCase" | "number" | "notEmail" | "notCommon" | "maxLength";
  ok: boolean;
  /** Shown on the live checklist. */
  label: string;
  /** Returned by the server when the rule fails. */
  error: string;
  /** Rules that only appear on the checklist once they fail, to keep it short. */
  hideUntilFailed?: boolean;
}

export function passwordRules(password: string, context: { email?: string } = {}): PasswordRule[] {
  const pw = normalizePassword(password);
  const len = Array.from(pw).length;
  const passphrase = len >= PASSPHRASE_LENGTH;
  const lower = pw.toLowerCase();
  const local = context.email?.split("@")[0]?.trim().toLowerCase();
  const common = COMMON_PASSWORDS.find((c) => lower.includes(c));
  return [
    { id: "length", ok: len >= PASSWORD_MIN_LENGTH, label: `At least ${PASSWORD_MIN_LENGTH} characters`, error: `Use at least ${PASSWORD_MIN_LENGTH} characters.` },
    {
      id: "mixedCase",
      ok: passphrase || (/\p{Ll}/u.test(pw) && /\p{Lu}/u.test(pw)),
      label: `Upper and lower case letters (or ${PASSPHRASE_LENGTH}+ characters)`,
      error: `Mix upper and lower case letters, or use a longer passphrase of ${PASSPHRASE_LENGTH} or more characters.`,
    },
    {
      id: "number",
      ok: passphrase || /\p{Nd}/u.test(pw),
      label: `At least one number (or ${PASSPHRASE_LENGTH}+ characters)`,
      error: `Include at least one number, or use a longer passphrase of ${PASSPHRASE_LENGTH} or more characters.`,
    },
    {
      id: "notEmail",
      ok: !(local && local.length >= 4 && lower.includes(local)),
      label: "Doesn't contain your email address",
      error: "Don't include your email address.",
      hideUntilFailed: true,
    },
    {
      id: "notCommon",
      ok: !common,
      label: common ? `Doesn't contain the common word "${common}"` : "No common words like \"password\"",
      error: common ? `Avoid common words like "${common}".` : "Avoid common words like 'password' or '123456'.",
      hideUntilFailed: true,
    },
    { id: "maxLength", ok: len <= PASSWORD_MAX_LENGTH, label: `At most ${PASSWORD_MAX_LENGTH} characters`, error: PASSWORD_TOO_LONG_MESSAGE, hideUntilFailed: true },
  ];
}

/** Password policy shared by register, reset and change. Empty when the password is acceptable. */
export function passwordPolicyErrors(password: string, context: { email?: string; name?: string } = {}): string[] {
  return passwordRules(password, context)
    .filter((r) => !r.ok)
    .map((r) => r.error);
}
