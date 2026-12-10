import type { ListingPreviewTarget } from "@clc/api/features/regions/client";
import {
  poolListingPreviewQueryOptions,
  voucherListingPreviewQueryOptions,
} from "@clc/api/features/regions/queries";
import { Trans } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";

import { Button } from "#/components/ui/button";
import { regionsClient } from "#/lib/api/regions";

type Place = { lat: number; lng: number } | undefined;

export function usePoolListingPreview(
  viewer: string,
  place: Place,
  enabled: boolean,
  target?: ListingPreviewTarget,
) {
  const editing = target && "poolAddress" in target;
  const required = Boolean(enabled && viewer && (place || editing));
  const query = useQuery({
    ...poolListingPreviewQueryOptions(
      regionsClient,
      viewer,
      place?.lat ?? null,
      place?.lng ?? null,
      target,
    ),
    enabled: required,
  });
  return {
    query,
    ready: !required || Boolean(query.data && !query.isFetching && !query.isError),
    required,
    staleDraft: false,
  };
}

export function useVoucherListingPreview(viewer: string, place: Place, enabled: boolean) {
  const required = Boolean(enabled && viewer && place);
  const query = useQuery({
    ...voucherListingPreviewQueryOptions(
      regionsClient,
      viewer,
      place?.lat ?? null,
      place?.lng ?? null,
    ),
    enabled: required,
  });
  return {
    query,
    ready: !required || Boolean(query.data && !query.isFetching && !query.isError),
    required,
    staleDraft: false,
  };
}

export function PoolListingPreviewNotice({
  listing,
  edit = false,
  keepsListingLive = false,
  kind = "pool",
}: {
  listing: ReturnType<typeof usePoolListingPreview>;
  edit?: boolean;
  keepsListingLive?: boolean;
  kind?: "pool" | "voucher";
}) {
  if (!listing.required) return null;
  if (listing.query.isError) {
    return (
      <div className="space-y-2 border border-border bg-card p-3 text-sm" role="alert">
        <p>
          <Trans>Couldn’t check the listing requirement.</Trans>
        </p>
        <Button type="button" variant="outline" tap onClick={() => void listing.query.refetch()}>
          <Trans>Retry</Trans>
        </Button>
      </div>
    );
  }
  if (listing.staleDraft) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        <Trans>The proposal changed. Close and reopen the editor to see the latest version.</Trans>
      </p>
    );
  }
  if (!listing.ready) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        <Trans>Checking listing requirements…</Trans>
      </p>
    );
  }
  if (listing.query.data?.policy !== "requiresApproval") return null;
  const region = listing.query.data.regionName;
  return (
    <div role="status" className="space-y-2 border border-border bg-card p-3 text-sm">
      <p>
        {edit ? (
          keepsListingLive ? (
            <Trans>
              Changes to this Pool’s public listing may need approval. The current listing stays
              visible during review.
            </Trans>
          ) : (
            <Trans>Changes to this Pool’s public listing may need approval.</Trans>
          )
        ) : kind === "voucher" ? (
          region ? (
            <Trans>This Voucher needs approval under the regional rules for {region}.</Trans>
          ) : (
            <Trans>This Voucher needs approval before it appears publicly.</Trans>
          )
        ) : region ? (
          <Trans>This Pool needs approval under the regional rules for {region}.</Trans>
        ) : (
          <Trans>This Pool needs approval before it appears publicly.</Trans>
        )}
      </p>
      <p>
        <Trans>
          We’ll notify you when a decision is made. Contact Helpdesk if you have questions.
        </Trans>
      </p>
    </div>
  );
}
