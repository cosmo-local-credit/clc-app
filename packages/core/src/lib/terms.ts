import { isHttpUrl, optionalTermsTextSchema, optionalTermsUrlSchema } from "./contact";

export const minimumTermsUrls = {
  voucher: "https://docs.cosmolocal.credit/governance/voucher-terms/v1/",
  pool: "https://docs.cosmolocal.credit/governance/pool-terms/v1/",
} as const;
export type TermsKind = keyof typeof minimumTermsUrls;

export const termsModes = ["url", "text"] as const;
export type TermsMode = (typeof termsModes)[number];

export function termsMode(terms: string | null | undefined): TermsMode {
  return !terms || isHttpUrl(terms) ? "url" : "text";
}

// Some earlier listings stored the minimum edition as their only terms.
// Never hide another edition, an unrelated URL or a written agreement.
export function additionalTerms(kind: TermsKind, stored: string | null | undefined) {
  const url = minimumTermsUrls[kind];
  if (!stored) return "";
  const value = stored.trim();
  return !value || value === url || value === url.slice(0, -1) ? "" : stored;
}

// Editing another field must not remove a previously stored minimum link.
export function termsForUpdate(
  kind: TermsKind,
  original: string | null | undefined,
  input: string,
) {
  if (input === "" && original && !additionalTerms(kind, original)) return original;
  return input;
}

export function termsValidators(mode: TermsMode) {
  const schema = mode === "text" ? optionalTermsTextSchema : optionalTermsUrlSchema;
  return { onBlur: schema, onSubmit: schema };
}
