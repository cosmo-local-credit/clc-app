import { ResourceTermsLink } from "#/components/transaction-terms";
import { Trans } from "@lingui/react/macro";

import { Button } from "#/components/ui/button";
import type { PoolTermsReview } from "#/features/pools/hooks/use-pool-terms-review";
import { PoolTermsNotice } from "./pool-terms-notice";

export function TransactionPoolTerms({
  review,
}: {
  review: PoolTermsReview & { recipientFailed?: boolean };
}) {
  if (review.failed) {
    return (
      <div className="flex items-center justify-between gap-2 text-sm" role="alert">
        {review.recipientFailed ? (
          <Trans>Couldn't load recipients.</Trans>
        ) : (
          <Trans>Couldn't load pool information.</Trans>
        )}
        <Button type="button" variant="outline" onClick={review.retry}>
          <Trans>Retry</Trans>
        </Button>
      </div>
    );
  }
  if (!review.ready)
    return (
      <p className="text-xs text-muted-foreground" role="status">
        <Trans>Loading…</Trans>
      </p>
    );
  if (!review.pools.length) return null;
  return (
    <div className="grid gap-1 break-words border border-border bg-card p-3">
      {review.pools.map((pool) => (
        <ResourceTermsLink key={pool.address} kind="pool" address={pool.address} name={pool.name} />
      ))}
      <PoolTermsNotice />
    </div>
  );
}
