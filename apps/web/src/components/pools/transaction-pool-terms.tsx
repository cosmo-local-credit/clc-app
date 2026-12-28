import { Trans } from "@lingui/react/macro";

import { Button } from "#/components/ui/button";
import type { PoolTermsReview } from "#/features/pools/hooks/use-pool-terms-review";
import { PoolTermsNotice } from "./pool-terms-notice";

export function TransactionPoolTerms({ review }: { review: PoolTermsReview }) {
  if (review.failed) {
    return (
      <div className="flex items-center justify-between gap-2 text-sm" role="alert">
        <Trans>Couldn't load pool information.</Trans>
        <Button type="button" variant="outline" onClick={review.retry}>
          <Trans>Retry</Trans>
        </Button>
      </div>
    );
  }
  if (!review.ready)
    return (
      <p className="text-xs text-muted-foreground" role="status">
        <Trans>Loading pool…</Trans>
      </p>
    );
  return review.defaults.map((pool) => (
    <div key={pool.address} className="grid gap-1 break-words border border-border bg-card p-3">
      <p dir="auto" className="text-sm font-medium">
        {pool.name || pool.address}
      </p>
      <PoolTermsNotice />
    </div>
  ));
}
