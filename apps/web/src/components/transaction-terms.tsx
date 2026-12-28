import type { TermsKind } from "@clc/core/lib/terms";
import { Trans } from "@lingui/react/macro";
import { MinimumTermsLink } from "#/components/minimum-terms-link";

// Opening the resource in a separate tab keeps the current payment review intact.
export function ResourceTermsLink({
  kind,
  address,
  name,
}: {
  kind: TermsKind;
  address: string;
  name: string;
}) {
  return (
    <a
      href={`/${kind}s/${encodeURIComponent(address)}?tab=info`}
      target="_blank"
      rel="noopener noreferrer"
      className="min-w-0 break-words text-sm font-medium underline underline-offset-2"
    >
      <bdi>{name || address}</bdi> · <Trans>Terms</Trans>
    </a>
  );
}

type TermsVoucher = { contractAddress?: string; symbol: string };

export function TransactionVoucherTerms({
  vouchers,
}: {
  vouchers: readonly (TermsVoucher | undefined)[];
}) {
  const unique = new Map<string, { address: string; name: string }>();
  for (const voucher of vouchers) {
    if (!voucher?.contractAddress) continue;
    unique.set(voucher.contractAddress.toLowerCase(), {
      address: voucher.contractAddress,
      name: voucher.symbol,
    });
  }
  if (!unique.size) return null;
  return (
    <div className="grid gap-1">
      <MinimumTermsLink kind="voucher" />
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {Array.from(unique, ([key, voucher]) => (
          <ResourceTermsLink key={key} kind="voucher" {...voucher} />
        ))}
      </div>
    </div>
  );
}
