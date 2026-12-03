import { Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { AuthenticatedRoute } from "#/components/auth/authenticated-route";
import { Button } from "#/components/ui/button";
import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { ResourceListingEditLink, ResourceListingPanel } from "./resource-listing-panel";
import {
  ListingScope,
  type ListingResource,
  StaffListingScope,
  useListingScope,
} from "./resource-listing-scope";

/** The resource URL stays canonical, even while public reads correctly return 404. */
export function ResourceListingRoute({
  kind,
  resourceRef,
  review,
  children,
}: ListingResource & { review?: true; children: ReactNode }) {
  if (review && resourceRef) {
    return (
      <AuthenticatedRoute>
        <ReviewEntry kind={kind} resourceRef={resourceRef} />
      </AuthenticatedRoute>
    );
  }
  return (
    <StaffListingScope kind={kind} resourceRef={resourceRef}>
      {children}
    </StaffListingScope>
  );
}

function ReviewEntry({ kind, resourceRef }: ListingResource) {
  const auth = useAuthStatus();
  if (!auth.isAuthenticated || !auth.session?.address) return null;
  return (
    <ListingScope
      key={auth.session.address}
      kind={kind}
      resourceRef={resourceRef}
      viewer={auth.session.address}
    >
      <ReviewPage kind={kind} resourceRef={resourceRef} />
    </ListingScope>
  );
}

function ReviewPage({ kind, resourceRef }: ListingResource) {
  const scope = useListingScope(kind, resourceRef);
  return (
    <main className="mx-auto w-full max-w-[720px] space-y-4 bg-background px-4 pb-bottom-nav pt-6">
      <Button asChild variant="outline" tap>
        <Link to="." search={(previous) => ({ ...previous, review: undefined })}>
          <Trans>View listing</Trans>
        </Link>
      </Button>
      {!scope || scope.query.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          <Trans>Checking listing review…</Trans>
        </p>
      ) : !scope.data ? (
        <div role="alert" className="space-y-2 border border-border bg-card p-4 text-sm">
          <p>
            <Trans>Couldn’t check this listing’s review.</Trans>
          </p>
          <Button
            tap
            variant="outline"
            pending={scope.query.isFetching}
            onClick={scope.query.refetch}
          >
            <Trans>Retry</Trans>
          </Button>
        </div>
      ) : (
        <>
          <h1
            dir="auto"
            className="break-words font-heading text-[1.75rem] font-bold leading-tight"
          >
            {scope.data.name}
          </h1>
          <ResourceListingEditLink kind={kind} resourceRef={resourceRef} />
          {!scope.data.review && !scope.data.canRetire && !scope.data.canRestore ? (
            <p role="status" className="text-sm text-muted-foreground">
              <Trans>No listings need review.</Trans>
            </p>
          ) : null}
          <ResourceListingPanel kind={kind} resourceRef={resourceRef} showPoolReview />
        </>
      )}
    </main>
  );
}
