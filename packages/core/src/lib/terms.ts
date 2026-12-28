import { isHttpUrl, optionalTermsTextSchema, optionalTermsUrlSchema } from "./contact";

export const termsModes = ["default", "url", "text"] as const;
export type TermsMode = (typeof termsModes)[number];

export function termsMode(defaultUrl: string, terms: string | null | undefined): TermsMode {
  if (terms === defaultUrl) return "default";
  // Older listings may have no terms. Editing another field must not add any.
  return !terms || isHttpUrl(terms) ? "url" : "text";
}

export function termsValidators(mode: TermsMode) {
  const schema = mode === "text" ? optionalTermsTextSchema : optionalTermsUrlSchema;
  return { onBlur: schema, onSubmit: schema };
}
