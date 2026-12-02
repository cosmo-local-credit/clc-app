import { adminKeys } from "@clc/api/features/admin/queries";
import {
  listingReviewKeys,
  listingReviewsQueryOptions,
  poolListingReviewQueryOptions,
} from "@clc/api/features/regions/queries";
import { poolListingChanges } from "@clc/core/features/regions/logic";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Suspense, useState } from "react";

import { LoadingBlock } from "#/components/admin/loading-block";
import { PageHeader } from "#/components/admin/page-header";
import { Button } from "#/components/ui/button";
import { LocationMap } from "#/components/ui/location-map.lazy";
import { Textarea } from "#/components/ui/textarea";
import { clcApi } from "#/lib/api";
import { errorMessage } from "#/lib/data-state";

export function ListingReviewQueue({ viewer }: { viewer: string }) {
  const [selection, select] = useState<string | null>(null);
  const [kind, setKind] = useState("all");
  const query = useInfiniteQuery(listingReviewsQueryOptions(clcApi.regions, viewer, "queue"));
  const rows =
    query.isError || query.isRefetching
      ? []
      : (query.data?.pages
          .flatMap((page) => page.reviews)
          .filter((item) => kind === "all" || item.kind === kind) ?? []);
  const item = query.isError
    ? undefined
    : query.data?.pages
        .flatMap((page) => page.reviews)
        .find((review) => review.address === selection);
  return (
    <section id="resources" className="grid gap-4">
      <PageHeader title="Resources" description="Pool listings awaiting approval" />
      <label className="grid max-w-56 gap-1.5 text-sm font-medium">
        Resource type
        <select
          className="h-9 border border-input bg-card px-2"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="all">All resources</option>
          <option value="pool">Pools</option>
        </select>
      </label>
      {query.isError ? (
        <div role="alert" className="space-y-2 border border-border bg-card p-4">
          <p>Couldn’t load listing reviews. {errorMessage(query.error)}</p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      ) : query.isPending || query.isRefetching ? (
        <LoadingBlock rows={3} />
      ) : rows.length ? (
        <ul className="divide-y divide-border border border-border bg-card">
          {rows.map((review) => (
            <li key={review.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span>
                <strong className="block text-sm">{review.name}</strong>
                <span className="text-xs text-muted-foreground">
                  {review.action === "edit" ? "Listing edit · " : ""}
                  {review.regionName ?? "Global review"} · {review.username ?? "Listing creator"}
                </span>
              </span>
              <Button
                variant="outline"
                aria-pressed={selection === review.address}
                onClick={() => select(review.address)}
              >
                Review listing
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border border-border bg-card p-4 text-sm">No listings need review.</p>
      )}
      {query.hasNextPage ? (
        <Button
          variant="outline"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Load more
        </Button>
      ) : null}
      {item ? (
        <ReviewDecision
          key={item.id}
          viewer={viewer}
          address={item.address}
          version={item.id}
          onDone={() => select(null)}
        />
      ) : null}
    </section>
  );
}

function ReviewDecision({
  viewer,
  address,
  version,
  onDone,
}: {
  viewer: string;
  address: string;
  version: string;
  onDone: () => void;
}) {
  const query = useQuery(poolListingReviewQueryOptions(clcApi.regions, viewer, address));
  const client = useQueryClient();
  const [decision, setDecision] = useState<"approved" | "denied">("approved");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [showPins, setShowPins] = useState(false);
  const data = query.data;
  const mutation = useMutation({
    mutationFn: (input: Parameters<typeof clcApi.regions.decidePoolListing>[1]) =>
      clcApi.regions.decidePoolListing(address, input),
    onSuccess: (_, result) => {
      onDone();
      void client.invalidateQueries({ queryKey: listingReviewKeys.all });
      if (result.status === "approved") {
        void client.invalidateQueries({ queryKey: adminKeys.pool(address) });
      }
    },
  });
  if (query.isError)
    return (
      <div role="alert" className="space-y-2 border border-border bg-card p-4">
        <p>Couldn’t open this review. {errorMessage(query.error)}</p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </div>
    );
  if (!data || query.isRefetching) return <LoadingBlock rows={2} />;
  if (!data.canDecide || data.review.id !== version)
    return <p role="status">This listing no longer needs your review.</p>;
  const changes = data.proposed ? poolListingChanges(data.pool, data.proposed) : [];
  const needsConfirmation = decision === "approved" && data.selfReview;
  const blocked = decision === "denied" ? !reason.trim() : needsConfirmation && !confirmed;
  return (
    <form
      className="grid gap-3 border border-border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked && !mutation.isPending) {
          mutation.mutate({
            version,
            status: decision,
            reason: decision === "denied" ? reason.trim() : undefined,
            confirmSelfReview: confirmed,
          });
        }
      }}
    >
      <h2 className="font-semibold">{data.review.name}</h2>
      <p className="font-data text-xs text-muted-foreground">{address}</p>
      {data.proposed ? (
        <section className="space-y-2">
          <p className="text-sm">
            The current listing remains published while these changes are reviewed.
          </p>
          {changes.some(({ field }) => field === "pin") ? (
            <Button
              type="button"
              variant="outline"
              aria-expanded={showPins}
              onClick={() => setShowPins(!showPins)}
            >
              {showPins ? "Hide map pins" : "Compare map pins"}
            </Button>
          ) : null}
          <dl className="divide-y divide-border text-sm">
            {changes.map(({ field, before, after }) => (
              <div key={field} className="space-y-1 py-2">
                <dt className="font-semibold">{comparisonLabels[field]}</dt>
                <dd className="grid grid-cols-2 gap-3">
                  {([before, after] as const).map((value, index) => (
                    <div key={index} className="min-w-0 space-y-1">
                      <p className="text-xs text-muted-foreground">
                        {index === 0 ? "Published" : "Proposed"}
                      </p>
                      {field === "pin" && showPins && value ? (
                        <Suspense fallback={<LoadingBlock rows={1} />}>
                          <LocationMap
                            lat={index === 0 ? data.pool.geoLat : data.proposed?.geoLat}
                            lng={index === 0 ? data.pool.geoLng : data.proposed?.geoLng}
                            className="h-40"
                          />
                        </Suspense>
                      ) : null}
                      {(field === "imageUrl" || field === "bannerUrl") && value ? (
                        <img
                          className="max-h-32 max-w-full object-contain"
                          src={value}
                          alt={comparisonLabels[field]}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <p className="whitespace-pre-wrap break-words">{value || "—"}</p>
                      )}
                    </div>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : data.pool.description ? (
        <p className="whitespace-pre-wrap text-sm">{data.pool.description}</p>
      ) : null}
      {!data.proposed && data.pool.locationName ? (
        <p className="text-sm">{data.pool.locationName}</p>
      ) : null}
      {!data.proposed && data.pool.terms ? (
        <p className="whitespace-pre-wrap text-sm">{data.pool.terms}</p>
      ) : null}
      <label className="grid max-w-56 gap-1.5 text-sm">
        Decision
        <select
          className="h-9 border border-input bg-card px-2"
          value={decision}
          onChange={(event) => {
            setDecision(event.target.value === "denied" ? "denied" : "approved");
            mutation.reset();
          }}
        >
          <option value="approved">{data.proposed ? "Approve changes" : "Approve listing"}</option>
          <option value="denied">{data.proposed ? "Deny changes" : "Deny listing"}</option>
        </select>
      </label>
      {decision === "denied" ? (
        <label className="grid gap-1.5 text-sm">
          Reason for denial
          <Textarea
            required
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
      ) : needsConfirmation ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          Confirm approval of my own listing
        </label>
      ) : null}
      {mutation.isError ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>{errorMessage(mutation.error)}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              mutation.reset();
              void query.refetch();
            }}
          >
            Refresh review
          </Button>
        </div>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={blocked || mutation.isPending}>
          {mutation.isPending
            ? "Saving…"
            : decision === "denied"
              ? "Confirm denial"
              : "Confirm approval"}
        </Button>
        <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const comparisonLabels = {
  name: "Display name",
  description: "Description",
  terms: "Terms",
  unitOfAccount: "Unit of account",
  locationName: "Location",
  pin: "Map pin",
  tags: "Tags",
  imageUrl: "Logo",
  bannerUrl: "Banner",
};
