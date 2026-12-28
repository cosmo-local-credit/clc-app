import { adminKeys } from "@clc/api/features/admin/queries";
import {
  listingReviewKeys,
  listingReviewsQueryOptions,
  poolListingReviewQueryOptions,
  resourceListingQueryOptions,
} from "@clc/api/features/regions/queries";
import {
  listingKinds,
  poolListingChanges,
  resourceListingChanges,
  type ListingReview,
} from "@clc/core/features/regions/logic";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Suspense, useState } from "react";

import { additionalTerms } from "@clc/core/lib/terms";
import { MinimumTermsLink } from "#/components/admin/additional-terms";
import { LoadingBlock } from "#/components/admin/loading-block";
import { PageHeader } from "#/components/admin/page-header";
import { Button } from "#/components/ui/button";
import { LocationMap } from "#/components/ui/location-map.lazy";
import { Textarea } from "#/components/ui/textarea";
import { clcApi } from "#/lib/api";
import { errorMessage } from "#/lib/data-state";
import { listingKindLabels } from "./listing-labels";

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
    : query.data?.pages.flatMap((page) => page.reviews).find((review) => review.id === selection);
  return (
    <section id="resources" className="grid gap-4">
      <PageHeader title="Resources" description="Listings awaiting approval" />
      <label className="grid max-w-56 gap-1.5 text-sm font-medium">
        Resource type
        <select
          className="h-9 border border-input bg-card px-2"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="all">All resources</option>
          {listingKinds.map((type) => (
            <option key={type} value={type}>
              {listingKindLabels[type]}
            </option>
          ))}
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
                  {" · "}
                  {listingKindLabels[review.kind]}
                </span>
              </span>
              <Button
                variant="outline"
                aria-pressed={selection === review.id}
                onClick={() => select(review.id)}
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
        <ReviewDecision key={item.id} viewer={viewer} item={item} onDone={() => select(null)} />
      ) : null}
    </section>
  );
}

function ReviewDecision({
  viewer,
  item,
  onDone,
}: {
  viewer: string;
  item: ListingReview;
  onDone: () => void;
}) {
  const { address, id: version, kind } = item;
  const ref = item.resourceRef ?? address;
  const pool = useQuery(
    poolListingReviewQueryOptions(clcApi.regions, kind === "pool" ? viewer : "", address),
  );
  const resource = useQuery(
    resourceListingQueryOptions(clcApi.regions, kind === "pool" ? "" : viewer, kind, ref),
  );
  const query = kind === "pool" ? pool : resource;
  const client = useQueryClient();
  const [decision, setDecision] = useState<"approved" | "denied">("approved");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [showPins, setShowPins] = useState(false);
  const data = kind === "pool" ? pool.data : resource.data;
  const mutation = useMutation({
    mutationFn: async (input: Parameters<typeof clcApi.regions.decidePoolListing>[1]) => {
      if (kind === "pool") await clcApi.regions.decidePoolListing(address, input);
      else await clcApi.regions.decideResourceListing(kind, ref, input);
    },
    onSuccess: (_, result) => {
      onDone();
      void client.invalidateQueries({ queryKey: listingReviewKeys.all });
      if (result.status === "approved" && kind === "pool") {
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
  if (!data.canDecide || data.review?.id !== version)
    return <p role="status">This listing no longer needs your review.</p>;
  const poolData = kind === "pool" ? pool.data : undefined;
  const extra = additionalTerms("pool", poolData?.pool.terms);
  const changes = poolData?.proposed ? poolListingChanges(poolData.pool, poolData.proposed) : [];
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
      <p className="font-data text-xs text-muted-foreground">{ref}</p>
      {kind === "pool" || kind === "voucher" ? <MinimumTermsLink kind={kind} /> : null}
      {poolData?.proposed ? (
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
                            lat={index === 0 ? poolData.pool.geoLat : poolData.proposed?.geoLat}
                            lng={index === 0 ? poolData.pool.geoLng : poolData.proposed?.geoLng}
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
                        <p className="whitespace-pre-wrap break-words">
                          {(field === "terms" ? additionalTerms("pool", value) : value) || "—"}
                        </p>
                      )}
                    </div>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : poolData?.pool.description ? (
        <p className="whitespace-pre-wrap text-sm">{poolData.pool.description}</p>
      ) : null}
      {!poolData?.proposed && poolData?.pool.locationName ? (
        <p className="text-sm">{poolData.pool.locationName}</p>
      ) : null}
      {!poolData?.proposed && extra ? (
        <div className="text-sm">
          <p className="font-semibold">Additional terms</p>
          <p className="whitespace-pre-wrap break-words">{extra}</p>
        </div>
      ) : null}
      {kind !== "pool" && resource.data ? (
        <ResourcePreview
          published={resource.data.published}
          proposed={resource.data.proposed}
          editing={item.action === "edit"}
        />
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
  terms: "Additional terms",
  unitOfAccount: "Unit of account",
  locationName: "Location",
  pin: "Map pin",
  tags: "Tags",
  imageUrl: "Logo",
  bannerUrl: "Banner",
};

function ResourcePreview({
  published,
  proposed,
  editing,
}: {
  published: Record<string, unknown> | null;
  proposed: Record<string, unknown> | null;
  editing: boolean;
}) {
  const [showPins, setShowPins] = useState(false);
  const values = resourceListingChanges(editing ? published : null, proposed ?? published);
  return (
    <section className="space-y-2">
      {editing ? (
        <p className="text-sm">
          The current listing remains published while these changes are reviewed.
        </p>
      ) : null}
      {values.some(({ field }) => field === "pin") ? (
        <Button
          type="button"
          variant="outline"
          aria-expanded={showPins}
          onClick={() => setShowPins(!showPins)}
        >
          {showPins ? "Hide map pins" : "Show map pins"}
        </Button>
      ) : null}
      <dl className="divide-y divide-border text-sm">
        {values.map(({ field, before, after }) => {
          const label =
            comparisonLabels[field as keyof typeof comparisonLabels] ??
            field.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
          return (
            <div key={field} className="space-y-1 py-2">
              <dt className="font-semibold">{label}</dt>
              <dd className={editing ? "grid grid-cols-2 gap-3" : ""}>
                {editing ? (
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs text-muted-foreground">Published</p>
                    <ResourceValue field={field} label={label} value={before} showPins={showPins} />
                  </div>
                ) : null}
                <div className="min-w-0 space-y-1">
                  {editing ? <p className="text-xs text-muted-foreground">Proposed</p> : null}
                  <ResourceValue field={field} label={label} value={after} showPins={showPins} />
                </div>
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

function ResourceValue({
  field,
  label,
  value,
  showPins,
}: {
  field: string;
  label: string;
  value: unknown;
  showPins: boolean;
}) {
  if (field === "terms" && typeof value === "string" && !additionalTerms("voucher", value))
    return <span>None</span>;
  if (field === "pin" && Array.isArray(value)) {
    const [lng, lat]: unknown[] = value;
    if (typeof lat === "number" && typeof lng === "number") {
      return (
        <>
          {showPins ? (
            <Suspense fallback={<LoadingBlock rows={1} />}>
              <LocationMap lat={lat} lng={lng} className="h-40" />
            </Suspense>
          ) : null}
          <p className="font-data">
            {lat}, {lng}
          </p>
        </>
      );
    }
  }
  if (/image|banner|logo|photo/i.test(field)) {
    const images = (Array.isArray(value) ? value : [value]).filter(
      (image): image is string => typeof image === "string" && /^https?:\/\//i.test(image),
    );
    if (images.length) {
      return (
        <div className="flex flex-wrap gap-2">
          {[...new Set(images)].map((image) => (
            <img
              key={image}
              src={image}
              alt={label}
              className="max-h-32 max-w-full object-contain"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ))}
        </div>
      );
    }
  }
  return (
    <p className="whitespace-pre-wrap break-words">
      {value == null ? "—" : typeof value === "string" ? value : JSON.stringify(value)}
    </p>
  );
}
