import type { Offering, OfferingFrequency } from "@clc/api/features/offerings/client";
import { formatOfferingDisplayPrice } from "@clc/core/features/market/logic";
import type { MarketplaceResult } from "@clc/core/features/marketplace/logic";
import { useLingui } from "@lingui/react/macro";

export function resolveOfferingDisplayPrice(offering: Offering, fallbackUoa: string | null) {
  return formatOfferingDisplayPrice(offering.pricePerUnit, offering.voucherUoa ?? fallbackUoa);
}

export function marketplaceOfferingPrice(row: MarketplaceResult): string | null {
  if (row.kind !== "offering") return null;
  const price = formatOfferingDisplayPrice(row.priceText ?? null, row.voucherUoa);
  if (!price) return null;
  return `${price.value} ${price.unit}${row.unit ? ` / ${row.unit}` : ""}`;
}

/** The offering's restock frequency as a word, or null when it has none. */
export function useOfferingFrequencyLabel(frequency: OfferingFrequency | null): string | null {
  const { t } = useLingui();
  switch (frequency) {
    case "day":
      return t`Daily`;
    case "week":
      return t`Weekly`;
    case "month":
      return t`Monthly`;
    case "year":
      return t`Yearly`;
    case null:
      return null;
  }
}
