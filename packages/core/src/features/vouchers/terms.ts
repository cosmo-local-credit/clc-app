import { termsMode } from "../../lib/terms";

export {
  termsModes as voucherTermsModes,
  type TermsMode as VoucherTermsMode,
  termsValidators as voucherTermsValidators,
} from "../../lib/terms";

// Only new vouchers default to this edition. Keep existing links pinned.
export const DEFAULT_VOUCHER_TERMS_URL =
  "https://docs.cosmolocal.credit/governance/voucher-terms/v1/";

export function voucherTermsMode(terms: string | null | undefined) {
  return termsMode(DEFAULT_VOUCHER_TERMS_URL, terms);
}
