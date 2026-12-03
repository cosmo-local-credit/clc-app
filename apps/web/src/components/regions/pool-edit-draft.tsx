import type { UserPool } from "@clc/api/features/pools/client";
import { poolListingReviewQueryOptions } from "@clc/api/features/regions/queries";
import type { PoolListingSnapshot } from "@clc/core/features/regions/logic";
import { Trans } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { Button } from "#/components/ui/button";
import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { regionsClient } from "#/lib/api/regions";

export function PoolEditDraft({
  pool,
  children,
  close,
}: {
  pool: UserPool;
  children: (draft?: PoolListingSnapshot) => ReactNode;
  close: () => void;
}) {
  if (!pool.listingEditVersion) return children();
  return (
    <LoadDraft key={pool.listingEditVersion} pool={pool} close={close}>
      {children}
    </LoadDraft>
  );
}

function LoadDraft({
  pool,
  children,
  close,
}: {
  pool: UserPool;
  children: (draft?: PoolListingSnapshot) => ReactNode;
  close: () => void;
}) {
  const viewer = useAuthStatus().session?.address ?? "";
  const query = useQuery(poolListingReviewQueryOptions(regionsClient, viewer, pool.address));
  if (query.isError) {
    return (
      <div className="space-y-2 p-4 text-sm" role="alert">
        <p>
          <Trans>Couldn’t load the proposed listing.</Trans>
        </p>
        <Button variant="outline" tap onClick={() => void query.refetch()}>
          <Trans>Retry</Trans>
        </Button>
      </div>
    );
  }
  if (!query.data) {
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        <Trans>Loading proposed listing…</Trans>
      </p>
    );
  }
  if (query.data.review.id !== pool.listingEditVersion || !query.data.proposed) {
    return (
      <div className="space-y-2 p-4 text-sm" role="status">
        <p>
          <Trans>
            The proposal changed. Close and reopen the editor to see the latest version.
          </Trans>
        </p>
        <Button variant="outline" tap onClick={close}>
          <Trans>Close</Trans>
        </Button>
      </div>
    );
  }
  return children(query.data.proposed);
}
