import { PoolEditDraft } from "#/components/regions/pool-edit-draft";
import { isUnlisted, type PoolListingSnapshot } from "@clc/core/features/regions/logic";
import { PoolListingPreviewNotice } from "#/components/regions/pool-listing-preview";
import type { UserPool } from "@clc/api/features/pools/client";
import { Trans } from "@lingui/react/macro";

import { Button } from "#/components/ui/button";
import type { PoolPrivateInfo } from "#/desktop/pools/detail/pool-info-desk";
import { PoolSidePanel } from "#/desktop/pools/detail/pool-side-panel";
import { usePoolProfileForm } from "#/features/pools/hooks/use-pool-profile-form";
import { PoolProfileFields } from "#/features/pools/ui/pool-profile-fields";

/** Edit the pool's catalog record in the side column. */
export function PoolProfileSide({
  pool,
  privateInfo,
  onClose,
}: {
  pool: UserPool;
  privateInfo?: PoolPrivateInfo;
  onClose: () => void;
}) {
  if (privateInfo?.isPending || privateInfo?.isError) {
    return (
      <PoolSidePanel title={<Trans>Edit pool details</Trans>} onClose={onClose}>
        {privateInfo.isPending ? (
          <p aria-busy="true" className="text-sm text-muted-foreground">
            <Trans>Loading pool information…</Trans>
          </p>
        ) : (
          <div role="alert" className="flex items-center justify-between gap-3 text-sm">
            <p>
              <Trans>Couldn't load pool information.</Trans>
            </p>
            <Button variant="outline" pending={privateInfo.isFetching} onClick={privateInfo.retry}>
              <Trans>Retry</Trans>
            </Button>
          </div>
        )}
      </PoolSidePanel>
    );
  }
  return (
    <PoolEditDraft pool={pool} close={onClose}>
      {(proposed) => <PoolProfileForm pool={pool} proposed={proposed} onClose={onClose} />}
    </PoolEditDraft>
  );
}

/** Mounted once the record is read: TanStack Form takes its defaults once. */
function PoolProfileForm({
  pool,
  proposed,
  onClose,
}: {
  pool: UserPool;
  proposed?: PoolListingSnapshot;
  onClose: () => void;
}) {
  const profile = usePoolProfileForm({ pool, proposed, onClose });
  const { form, inFlight, imageBusy, listing } = profile;
  return (
    <PoolSidePanel
      title={<Trans>Edit pool details</Trans>}
      onClose={onClose}
      onSubmit={() => void form.handleSubmit()}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" disabled={inFlight} onClick={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button type="submit" pending={inFlight || imageBusy} disabled={!listing.ready}>
            {imageBusy ? (
              <Trans>Uploading…</Trans>
            ) : inFlight ? (
              <Trans>Saving…</Trans>
            ) : (
              <Trans>Save changes</Trans>
            )}
          </Button>
        </div>
      }
    >
      <PoolListingPreviewNotice
        listing={listing}
        edit
        keepsListingLive={pool.active !== false && !isUnlisted(pool.listingStatus)}
      />
      <PoolProfileFields pool={pool} profile={profile} />
    </PoolSidePanel>
  );
}
