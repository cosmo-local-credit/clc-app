import {
  listingReviewsQueryOptions,
  retiredResourcesQueryOptions,
} from "@clc/api/features/regions/queries";
import {
  listingKinds,
  type ListingKind,
  type ListingReview,
  type ListingReviewView,
} from "@clc/core/features/regions/logic";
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
import { parseWantId } from "#/lib/navigation/want-sheet-search";

function ListingResource({
  item,
  children,
}: {
  item: Pick<ListingReview, "kind" | "resourceRef"> & { address?: string };
  children: ReactNode;
}) {
  const ref = item.resourceRef ?? item.address;
  const className = "font-semibold underline";
  const search = { review: true } as const;
  const address = parseVoucherAddress(ref);
  if (item.kind === "pool" && address) {
    return (
      <Link
        className={className}
        to="/pools/$poolAddress"
        params={{ poolAddress: address }}
        search={search}
      >
        {children}
      </Link>
    );
  }
  if (item.kind === "voucher" && address) {
    return (
      <Link
        className={className}
        to="/vouchers/$voucherAddress"
        params={{ voucherAddress: address }}
        search={search}
      >
        {children}
      </Link>
    );
  }
  const id = parseWantId(ref);
  if (id && item.kind === "want") {
    return (
      <Link className={className} to="/wants/$wantId" params={{ wantId: id }} search={search}>
        {children}
      </Link>
    );
  }
  if (id && item.kind === "catalog") {
    return (
      <Link
        className={className}
        to="/catalogs/$catalogId"
        params={{ catalogId: id }}
        search={search}
      >
        {children}
      </Link>
    );
  }
  if (id && item.kind === "post") {
    return (
      <Link className={className} to="/posts/$reportId" params={{ reportId: id }} search={search}>
        {children}
      </Link>
    );
  }
  return <strong>{children}</strong>;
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
  const { name, profileAddress, regionName } = item;
  const time = item.decidedAt ?? item.submittedAt;
  const label: Record<ListingKind, string> = {
    catalog: t`Catalog`,
    want: t`Want`,
    voucher: t`Voucher`,
    post: t`Post`,
    pool: t`Pool`,
  };
  return (
    <li className="space-y-1 p-3 text-sm">
      <p className="text-xs text-muted-foreground">{label[item.kind]}</p>
      <p>
        {item.action === "edit" ? (
          item.status === "pending" ? (
            regionName ? (
              <Trans>
                <ListingCreator address={profileAddress}>{username}</ListingCreator> proposed
                changes to <ListingResource item={item}>{name}</ListingResource> in {regionName}.
              </Trans>
            ) : (
              <Trans>
                <ListingCreator address={profileAddress}>{username}</ListingCreator> proposed
                changes to <ListingResource item={item}>{name}</ListingResource>.
              </Trans>
            )
          ) : item.status === "approved" ? (
            <Trans>
              Your listing changes for <ListingResource item={item}>{name}</ListingResource> were
              approved.
            </Trans>
          ) : (
            <Trans>
              Your listing changes for <ListingResource item={item}>{name}</ListingResource> were
              denied.
            </Trans>
          )
        ) : item.status === "pending" ? (
          regionName ? (
            <Trans>
              <ListingCreator address={profileAddress}>{username}</ListingCreator> requested
              approval to list <ListingResource item={item}>{name}</ListingResource> in {regionName}
              .
            </Trans>
          ) : (
            <Trans>
              <ListingCreator address={profileAddress}>{username}</ListingCreator> requested
              approval to list <ListingResource item={item}>{name}</ListingResource>.
            </Trans>
          )
        ) : item.status === "approved" ? (
          <Trans>
            Your listing for <ListingResource item={item}>{name}</ListingResource> was approved.
          </Trans>
        ) : (
          <Trans>
            Your listing for <ListingResource item={item}>{name}</ListingResource> was denied.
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

function RetiredResourceSection({ viewer }: { viewer: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className="space-y-2">
      <Button tap variant="outline" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <Trans>Retired resources</Trans>
      </Button>
      {expanded ? <RetiredResourceList viewer={viewer} /> : null}
    </section>
  );
}

function RetiredResourceList({ viewer }: { viewer: string }) {
  const query = useInfiniteQuery(retiredResourcesQueryOptions(regionsClient, viewer));
  if (query.isError) {
    return (
      <div className="space-y-2 border border-border bg-card p-3 text-sm" role="alert">
        <p>
          <Trans>Couldn’t load retired resources.</Trans>
        </p>
        <Button tap variant="outline" onClick={() => void query.refetch()}>
          <Trans>Retry</Trans>
        </Button>
      </div>
    );
  }
  if (query.isPending || query.isRefetching) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner />
        <Trans>Loading…</Trans>
      </p>
    );
  }
  const resources = query.data.pages.flatMap((page) => page.resources);
  if (!resources.length) {
    return (
      <p className="text-sm text-muted-foreground">
        <Trans>No retired resources.</Trans>
      </p>
    );
  }
  return (
    <>
      <ul className="divide-y divide-border border border-border bg-card">
        {resources.map((resource) => (
          <li key={`${resource.kind}:${resource.resourceRef}`} className="p-3 text-sm">
            <ListingResource item={resource}>{resource.name}</ListingResource>
          </li>
        ))}
      </ul>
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
    </>
  );
}

function ListingFeed({
  query,
  queue = false,
}: {
  query: ReturnType<typeof useListingFeed>;
  queue?: boolean;
}) {
  const { t } = useLingui();
  const [kind, setKind] = useState("all");
  const kinds: Record<ListingKind, string> = {
    catalog: t`Catalogs`,
    want: t`Wants`,
    voucher: t`Vouchers`,
    post: t`Posts`,
    pool: t`Pools`,
  };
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
              onChange={(event) => setKind(event.target.value)}
            >
              <option value="all">{t`All resources`}</option>
              {listingKinds.map((type) => (
                <option key={type} value={type}>
                  {kinds[type]}
                </option>
              ))}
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
  const reviewer =
    (isAdminRole(role) || isRegionalAdminRole(role)) &&
    (auth.session?.accountLifecycle ?? "ACTIVE") === "ACTIVE"
      ? viewer
      : "";
  const queue = useListingFeed(reviewer, "queue");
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
      {listing.reviewer ? (
        <>
          <ListingFeed query={listing.queue} queue />
          <RetiredResourceSection key={listing.reviewer.toLowerCase()} viewer={listing.reviewer} />
        </>
      ) : null}
      <ListingFeed query={listing.outcomes} />
    </>
  );
}
