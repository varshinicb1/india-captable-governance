/** Signing methods for agreements. No Node imports: the agreements tab uses these on the client. */

export type LeegalityMethod = "aadhaar" | "dsc" | "aadhaar_estamp";
/** "simple" is Stakethread's own e-signature (private link, email code, audit trail). Free. */
export type SigningMethod = "simple" | LeegalityMethod;

export const METHOD_LABEL: Record<SigningMethod, string> = {
  simple: "Simple e-signature (link and email code)",
  aadhaar: "Aadhaar eSign",
  dsc: "DSC (digital signature certificate)",
  aadhaar_estamp: "Aadhaar eSign with e-stamp paper",
};

export const METHOD_HINT: Record<SigningMethod, string> = {
  simple: "Free. Fine for routine approvals, consents and NDAs. The company proves who signed with the audit trail.",
  aadhaar: "Each signer signs with an Aadhaar one-time code through Leegality. A reliable signature under the IT Act.",
  dsc: "Each signer uses their DSC token or cloud DSC through Leegality. Suits directors who already have one.",
  aadhaar_estamp: "Leegality attaches state e-stamp paper for the duty you enter, then everyone signs with Aadhaar eSign.",
};

export function isSigningMethod(v: unknown): v is SigningMethod {
  return v === "simple" || v === "aadhaar" || v === "dsc" || v === "aadhaar_estamp";
}

export const isLeegalityMethod = (m: SigningMethod): m is LeegalityMethod => m !== "simple";
