import { formatTokenAmountFixed } from "@clc/core/features/wallet/logic";
import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { RiArrowDownSLine, RiCoinLine, RiFileCopyLine, RiSendPlane2Line } from "react-icons/ri";

import { Button } from "#/components/ui/button";
import { CopyableInfoValue } from "#/components/ui/copyable-info-value";
import { SectionHeading } from "#/components/ui/section-heading";
import { Spinner } from "#/components/ui/spinner";
import type { RoutedReceipt } from "#/features/credit/hooks/use-routed-swap-receipt";
import { CreditFailureNotice } from "#/features/credit/ui/credit-failure-notice";
import { CreditPoolLink } from "#/features/credit/ui/credit-pool-link";
import { CreditSwapBreakdown } from "#/features/credit/ui/credit-swap-breakdown";
import { CHAIN_INFO } from "#/lib/chain";
import { cn } from "#/lib/utils";

import { ShareReceiptButton } from "./share-receipt-button";
import { FailureCross, PendingClock, StatusPill, SuccessCheck } from "./wallet-status";

/** Layout-neutral receipt sections. The surrounding canvas owns spacing and scrolling. */
export function RoutedSwapReceiptBody({
  receipt,
  heading,
}: {
  receipt: RoutedReceipt;
  heading: (title: ReactNode) => ReactNode;
}) {
  const { swap, failed, confirmed } = receipt;
  return (
    <>
      <header className="flex flex-col items-center gap-3 text-center">
        {failed ? <FailureCross /> : confirmed ? <SuccessCheck /> : <PendingClock />}
        {heading(
          failed ? (
            <Trans>Exchange failed</Trans>
          ) : receipt.missing ? (
            <Trans>Exchange unavailable</Trans>
          ) : confirmed ? (
            <Trans>Exchanged</Trans>
          ) : (
            <Trans>Exchanging…</Trans>
          ),
        )}
        {receipt.failureMessage ? (
          <p className="text-sm text-muted-foreground">{receipt.failureMessage}</p>
        ) : null}
      </header>
      {receipt.error ? (
        <CreditFailureNotice
          error={receipt.error}
          onRetry={receipt.retry}
          retrying={receipt.retrying}
        />
      ) : null}

      {swap ? (
        <div className="border border-border bg-card">
          <ReceiptRow label={<Trans>You spent</Trans>}>
            {receipt.amount(swap.tokenIn, receipt.spent)}
          </ReceiptRow>
          <ReceiptRow
            label={
              receipt.hasReceivedAmount ? (
                <Trans>You received</Trans>
              ) : (
                <Trans>Minimum received</Trans>
              )
            }
            last
          >
            {receipt.receivedLabel}
          </ReceiptRow>
        </div>
      ) : receipt.loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Spinner />
          <Trans>Loading receipt…</Trans>
        </p>
      ) : null}

      <ReceiptActions receipt={receipt} />
      {swap ? <ReceiptDetails receipt={receipt} swap={swap} /> : null}
    </>
  );
}

export function RoutedSwapReviews({
  receipt,
  prompt,
}: {
  receipt: RoutedReceipt;
  prompt: (poolAddress: string) => ReactNode;
}) {
  if (!receipt.reviewPools.length) return null;
  return (
    <section className="space-y-3" aria-labelledby="routed-swap-reviews">
      <SectionHeading id="routed-swap-reviews">
        <Trans>Reviews</Trans>
      </SectionHeading>
      {receipt.reviewPools.map((address) => (
        <div key={address} className="space-y-2">
          <CreditPoolLink
            address={address}
            name={receipt.poolName(address)}
            className="text-sm font-semibold"
          />
          {prompt(address)}
        </div>
      ))}
    </section>
  );
}

function ReceiptActions({ receipt }: { receipt: RoutedReceipt }) {
  const { t } = useLingui();
  const { confirmed, failed, redeem, send, explorerUrl, voucherSymbol } = receipt;
  if (!confirmed && !failed && !explorerUrl) return null;
  const { sentLabel, amountLabel } = receipt.shareAmounts ?? {};
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start gap-2" role="group" aria-label={t`Swap receipt`}>
        {confirmed ? (
          <>
            {redeem ? (
              <Button asChild tap>
                <Link to="/wallet/send/amount" search={redeem}>
                  <RiCoinLine className="size-4" aria-hidden="true" />
                  <Trans>Redeem</Trans>
                </Link>
              </Button>
            ) : (
              <Button variant="outline" tap disabled>
                <RiCoinLine className="size-4" aria-hidden="true" />
                <Trans>Redeem</Trans>
              </Button>
            )}
            {send ? (
              <Button asChild variant="outline" tap>
                <Link to="/wallet/send" search={send}>
                  <RiSendPlane2Line className="size-4" aria-hidden="true" />
                  <Trans>Send {receipt.voucherSymbol}</Trans>
                </Link>
              </Button>
            ) : (
              <Button variant="outline" tap disabled>
                <RiSendPlane2Line className="size-4" aria-hidden="true" />
                {voucherSymbol ? <Trans>Send {receipt.voucherSymbol}</Trans> : <Trans>Send</Trans>}
              </Button>
            )}
            {explorerUrl ? (
              <ShareReceiptButton
                title={t`Swap receipt`}
                lines={[
                  sentLabel && amountLabel && sentLabel !== "—" && amountLabel !== "—"
                    ? t`I swapped ${sentLabel} for ${amountLabel}.`
                    : t`I made a swap.`,
                ]}
                url={explorerUrl}
              />
            ) : null}
          </>
        ) : null}
        {explorerUrl ? (
          <Button asChild tap variant="outline">
            <a href={explorerUrl} rel="noopener noreferrer" target="_blank">
              {CHAIN_INFO.explorerName}
            </a>
          </Button>
        ) : null}
        {confirmed || failed ? (
          <Button tap variant={redeem ? "outline" : "default"} onClick={receipt.done}>
            <Trans>Done</Trans>
          </Button>
        ) : null}
      </div>
      {receipt.voucherError ? (
        <CreditFailureNotice
          error={receipt.voucherError}
          onRetry={receipt.retryVoucher}
          retrying={receipt.checkingVoucher}
        />
      ) : confirmed && !redeem ? (
        <p className="text-xs text-muted-foreground" role="status">
          {receipt.settling ? (
            <Trans>Settling…</Trans>
          ) : receipt.checkingVoucher ? (
            <Trans>Loading…</Trans>
          ) : (
            <Trans>Redeem unavailable.</Trans>
          )}
        </p>
      ) : null}
    </div>
  );
}

function ReceiptDetails({
  receipt,
  swap,
}: {
  receipt: RoutedReceipt;
  swap: NonNullable<RoutedReceipt["swap"]>;
}) {
  const { t } = useLingui();
  const { amount, fee, failed, confirmed, locale, txHash, block } = receipt;
  const copy = (value: string) => void navigator.clipboard?.writeText(value);
  return (
    <details className="group border border-border bg-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 px-3 font-semibold text-sm [&::-webkit-details-marker]:hidden">
        <Trans>Details</Trans>
        <RiArrowDownSLine
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="border-t border-border">
        {swap.hops.map((hop, index) => (
          <CreditSwapBreakdown
            key={hop.index}
            position={formatTokenAmountFixed(String(index + 1), 0, 0, locale)}
            path={`${receipt.symbol(hop.tokenIn)} → ${receipt.symbol(hop.tokenOut)}`}
            poolName={receipt.poolName(hop.pool)}
            poolAddress={hop.pool}
            lines={[
              {
                key: "sent",
                label: <Trans>Sent</Trans>,
                value: amount(hop.tokenIn, hop.settledAmountIn ?? hop.amountIn),
              },
              {
                key: "pool",
                label: <Trans>Pool fee</Trans>,
                value: fee(hop.tokenOut, hop.poolFee),
              },
              {
                key: "protocol",
                label: <Trans>Protocol fee</Trans>,
                value: fee(hop.tokenOut, hop.protocolFee),
              },
              {
                key: "received",
                label: <Trans>Received</Trans>,
                value: hop.settledAt ? (
                  amount(hop.tokenOut, hop.amountOut)
                ) : (
                  <Trans>Settling…</Trans>
                ),
              },
            ]}
          />
        ))}
        <ReceiptRow label={<Trans>Minimum received</Trans>}>
          {amount(swap.tokenOut, swap.minAmountOut)}
        </ReceiptRow>
        {receipt.bridgeRemainder
          .filter((entry) => BigInt(entry.amount) > 0n)
          .map((entry) => (
            <ReceiptRow key={entry.voucher} label={<Trans>Left in your wallet</Trans>}>
              {amount(entry.voucher, entry.amount)}
            </ReceiptRow>
          ))}
        {txHash ? (
          <ReceiptRow label={<Trans>Transaction</Trans>}>
            <CopyableInfoValue value={txHash} label={t`Copy transaction hash`} onCopy={copy} />
          </ReceiptRow>
        ) : null}
        {block !== null ? (
          <ReceiptRow label={<Trans>Block number</Trans>}>{block}</ReceiptRow>
        ) : null}
        <ReceiptRow label={<Trans>Tracking ID</Trans>}>
          <button
            type="button"
            aria-label={t`Copy tracking ID`}
            onClick={() => copy(swap.trackingId)}
            className="flex min-w-0 items-center gap-1.5 bg-card text-end"
          >
            <span className="min-w-0 break-all">{swap.trackingId}</span>
            <span className="flex size-6 shrink-0 items-center justify-center bg-muted text-muted-foreground">
              <RiFileCopyLine className="size-3" aria-hidden="true" />
            </span>
          </button>
        </ReceiptRow>
        <ReceiptRow label={<Trans>Status</Trans>} last>
          <StatusPill
            tone={failed ? "error" : confirmed ? "success" : "pending"}
            label={failed ? t`Reverted` : confirmed ? t`Confirmed` : t`Pending`}
          />
        </ReceiptRow>
      </div>
    </details>
  );
}

function ReceiptRow({
  label,
  last = false,
  children,
}: {
  label: ReactNode;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-h-11 items-center justify-between gap-3 px-3 py-2.5",
        !last && "border-b border-border",
      )}
    >
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span dir="ltr" className="min-w-0 break-words text-end font-mono text-xs font-semibold">
        {children}
      </span>
    </div>
  );
}
