import type { RetirementPreview } from "@clc/api/features/retirement/client";
import { Plural, Trans } from "@lingui/react/macro";
import { formatUnits } from "viem";

export function RetirementBalanceSummary({
  preview,
  owner = false,
}: {
  preview: RetirementPreview;
  owner?: boolean;
}) {
  const { amountOutsideOwnerRaw, decimals, symbol, active, resourceType, positiveTokenCount } =
    preview;
  const amount =
    amountOutsideOwnerRaw != null ? formatUnits(BigInt(amountOutsideOwnerRaw), decimals) : null;
  return (
    <div className="space-y-2 border border-border bg-muted p-3 text-sm" role="status">
      {resourceType === "voucher" ? (
        <p>
          {owner ? (
            <Trans>
              Other accounts hold{" "}
              <strong className="font-mono" dir="ltr">
                {amount} {symbol}
              </strong>{" "}
              of your voucher.
            </Trans>
          ) : (
            <Trans>
              Other accounts hold{" "}
              <strong className="font-mono" dir="ltr">
                {amount} {symbol}
              </strong>{" "}
              of this voucher.
            </Trans>
          )}
        </p>
      ) : (
        <>
          <p>
            {owner ? (
              <Plural
                value={positiveTokenCount ?? 0}
                one="Your pool holds # known voucher type with a positive balance."
                other="Your pool holds # known voucher types with positive balances."
              />
            ) : (
              <Plural
                value={positiveTokenCount ?? 0}
                one="This pool holds # known voucher type with a positive balance."
                other="This pool holds # known voucher types with positive balances."
              />
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            <Trans>
              This check includes known pool holdings. Tokens not yet tracked may be missing.
            </Trans>
          </p>
        </>
      )}
      {!active ? (
        <p>
          <Trans>This resource is already retired.</Trans>
        </p>
      ) : null}
    </div>
  );
}
