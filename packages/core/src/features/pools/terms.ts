import { termsMode } from "../../lib/terms";

export {
  termsModes as poolTermsModes,
  type TermsMode as PoolTermsMode,
  termsValidators as poolTermsValidators,
} from "../../lib/terms";

// Only new pools default to this edition. Keep existing links pinned.
export const DEFAULT_POOL_TERMS_URL = "https://docs.cosmolocal.credit/governance/pool-terms/v1/";

export function poolTermsMode(terms: string | null | undefined) {
  return termsMode(DEFAULT_POOL_TERMS_URL, terms);
}
