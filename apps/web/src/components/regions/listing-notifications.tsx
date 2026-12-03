import { listingReviewsQueryOptions } from "@clc/api/features/regions/queries";
import type { ListingReview, ListingReviewView } from "@clc/core/features/regions/logic";
import { isAdminRole, isRegionalAdminRole } from "@clc/core/features/users/roles";
import { Trans, useLingui } from "@lingui/react/macro";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";

import { Button } from "#/components/ui/button";
import { SectionHeading } from "#/components/ui/section-heading";
import { Spinner } from "#/components/ui/spinner";
import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { regionsClient } from "#/lib/api/regions";
import { parseVoucherAddress } from "#/lib/navigation/voucher-sheet-search";

function ListingPool({ address, children }: { address: string; children: ReactNode }) {
  const poolAddress = parseVoucherAddress(address);
  return poolAddress ? (
    <Link className="font-semibold underline" to="/pools/$poolAddress" params={{ poolAddress }}>
      {children}
    </Link>
  ) : (
    <strong>{children}</strong>
  );
}

function ListingCreator({ address, children }: { address: string | null; children: ReactNode }) {
  const profileAddress = parseVoucherAddress(address);
  return profileAddress ? (
    <Link className="underline" to="/profiles/$address" params={{ address: profileAddress }}>
      {children}
    </Link>
  ) : (
    <>{children}</>
  );
}

function ListingNotice({ item }: { item: ListingReview }) {
  const { i18n, t } = useLingui();
  const username = item.username ?? t`Listing creator`;
  const { name, address, profileAddress, regionName } = item;
  const time = item.decidedAt ?? item.submittedAt;
  return (
    <li className="space-y-1 p-3 text-sm">
      <p>
        {item.action === "edit" ? (
          item.status === "pending" ? (
            regionName ? (
              <Trans>
                <ListingCreator address={profileAddress}>{username}</ListingCreator> proposed
                changes to <ListingPool address={address}>{name}</ListingPool> in {regionName}.
              </Trans>
            ) : (
              <Trans>
                <ListingCreator address={profileAddress}>{username}</ListingCreator> proposed
                changes to <ListingPool address={address}>{name}</ListingPool>.
              </Trans>
            )
          ) : item.status === "approved" ? (
            <Trans>
              Your listing changes for <ListingPool address={address}>{name}</ListingPool> were
              approved.
            </Trans>
          ) : (
            <Trans>
              Your listing changes for <ListingPool address={address}>{name}</ListingPool> were
              denied.
            </Trans>
          )
        ) : item.status === "pending" ? (
          regionName ? (
            <Trans>
              <ListingCreator address={profileAddress}>{username}</ListingCreator> requested
              approval to list <ListingPool address={address}>{name}</ListingPool> in {regionName}.
            </Trans>
          ) : (
            <Trans>
              <ListingCreator address={profileAddress}>{username}</ListingCreator> requested
              approval to list <ListingPool address={address}>{name}</ListingPool>.
            </Trans>
          )
        ) : item.status === "approved" ? (
          <Trans>
            Your listing for <ListingPool address={address}>{name}</ListingPool> was approved.
          </Trans>
        ) : (
          <Trans>
            Your listing for <ListingPool address={address}>{name}</ListingPool> was denied.
          </Trans>
        )}
      </p>
      {item.denialReason ? (
        <p className="whitespace-pre-wrap text-xs">{item.denialReason}</p>
      ) : null}
      <time dateTime={time} className="font-mono text-2xs text-muted-foreground">
        {i18n.date(new Date(time), { dateStyle: "short", timeStyle: "short" })}
      </time>
    </li>
  );
}

function useListingFeed(viewer: string, view: ListingReviewView) {
  return useInfiniteQuery(listingReviewsQueryOptions(regionsClient, viewer, view));
}

function ListingFeed({
  query,
  queue = false,
}: {
  query: ReturnType<typeof useListingFeed>;
  queue?: boolean;
}) {
  const { t } = useLingui();
  const [kind, setKind] = useState<"all" | "pool">("all");
  const entries =
    query.isError || query.isRefetching
      ? []
      : (query.data?.pages
          .flatMap((page) => page.reviews)
          .filter((item) => kind === "all" || item.kind === kind) ?? []);
  if (query.fetchStatus === "idle" && !query.data && !query.isError) return null;
  if (query.isError)
    return (
      <div className="space-y-2 border border-border bg-card p-3 text-sm" role="alert">
        <p>
          <Trans>Couldn’t load listing reviews.</Trans>
        </p>
        <Button tap variant="outline" onClick={() => void query.refetch()}>
          <Trans>Retry</Trans>
        </Button>
      </div>
    );
  if (!queue && !entries.length) return null;
  return (
    <section className="space-y-2">
      {queue ? (
        <>
          <SectionHeading>
            <Trans>Resources</Trans>
          </SectionHeading>
          <label className="grid gap-1 text-sm">
            <Trans>Resource type</Trans>
            <select
              className="h-9 border border-foreground/25 bg-card px-2"
              value={kind}
              onChange={(event) => setKind(event.target.value === "pool" ? "pool" : "all")}
            >
              <option value="all">{t`All resources`}</option>
              <option value="pool">{t`Pools`}</option>
            </select>
          </label>
        </>
      ) : (
        <SectionHeading>
          <Trans>Listing decisions</Trans>
        </SectionHeading>
      )}
      {query.isPending || query.isRefetching ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner />
          <Trans>Loading listing reviews…</Trans>
        </p>
      ) : entries.length ? (
        <ul className="divide-y divide-border border border-border bg-card">
          {entries.map((item) => (
            <ListingNotice key={item.id} item={item} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          <Trans>No listings need review.</Trans>
        </p>
      )}
      {query.hasNextPage ? (
        <Button
          tap
          variant="outline"
          pending={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          <Trans>Load more</Trans>
        </Button>
      ) : null}
    </section>
  );
}

export function useListingNotifications() {
  const auth = useAuthStatus();
  const viewer = auth.isAuthenticated ? (auth.session?.address ?? "") : "";
  const role = auth.session?.role;
  const reviewer = isAdminRole(role) || isRegionalAdminRole(role);
  const queue = useListingFeed(reviewer ? viewer : "", "queue");
  const outcomes = useListingFeed(viewer, "outcomes");
  return {
    queue,
    outcomes,
    reviewer,
    hasItems: [queue, outcomes].some((query) =>
      query.data?.pages.some((page) => page.reviews.length),
    ),
  };
}

export function ListingNotifications({
  listing,
}: {
  listing: ReturnType<typeof useListingNotifications>;
}) {
  return (
    <>
      {listing.reviewer ? <ListingFeed query={listing.queue} queue /> : null}
      <ListingFeed query={listing.outcomes} />
    </>
  );
}
