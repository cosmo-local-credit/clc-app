import { catalogKeys } from "@clc/api/features/catalogs/queries";
import { voucherKeys } from "@clc/api/features/market/queries";
import { marketMapKeys } from "@clc/api/features/market-map/queries";
import { marketplaceKeys } from "@clc/api/features/marketplace/queries";
import { offeringKeys } from "@clc/api/features/offerings/queries";
import { poolKeys } from "@clc/api/features/pools/queries";
import { publicProfileKeys } from "@clc/api/features/public-profiles/queries";
import { listingReviewKeys } from "@clc/api/features/regions/queries";
import { reportKeys } from "@clc/api/features/reports/queries";
import { resourceLimitKeys } from "@clc/api/features/resource-limits/queries";
import {
  retirementKeys,
  retirementPreviewQueryOptions,
} from "@clc/api/features/retirement/queries";
import { isVoucherDisplaySymbolConflict } from "@clc/api/features/symbols/client";
import { wantKeys } from "@clc/api/features/wants/queries";
import {
  resourceListingChanges,
  type ResourceListingDetail,
} from "@clc/core/features/regions/logic";
import { isHttpUrl } from "@clc/core/lib/contact";
import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { SectionHeading } from "#/components/ui/section-heading";
import { Textarea } from "#/components/ui/textarea";
import { RetirementBalanceSummary } from "#/components/retirement/retirement-balance-summary";
import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { regionsClient } from "#/lib/api/regions";
import { retirementClient } from "#/lib/api/retirement";
import { type ListingResource, useListingScope } from "./resource-listing-scope";

type ListingAction = "approve" | "deny" | "retire" | "restore" | "discard";

/** Staff actions are rendered only from the selected resource's protected read. */
export function ResourceListingPanel({
  kind,
  resourceRef,
  showPoolReview = false,
}: ListingResource & { showPoolReview?: boolean }) {
  const scope = useListingScope(kind, resourceRef);
  if (!scope?.data) return null;
  const review = kind !== "pool" || showPoolReview ? scope.data.review : null;
  if (!review && !scope.data.canRetire && !scope.data.canRestore) return null;
  return (
    <ListingActions
      key={`${kind}:${resourceRef}:${review?.id ?? "listing"}`}
      kind={kind}
      resourceRef={resourceRef}
      data={scope.data}
      review={review}
      checking={scope.query.isFetching}
      refresh={scope.query.refetch}
    />
  );
}

export function ResourceListingUnavailable({
  kind,
  resourceRef,
  children,
}: ListingResource & { children: ReactNode }) {
  const scope = useListingScope(kind, resourceRef);
  if (scope?.query.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        <Trans>Checking listing review…</Trans>
      </p>
    );
  }
  if (!scope?.data || (!scope.data.review && !scope.data.canRestore)) return children;
  return (
    <div className="space-y-3">
      <h1 dir="auto" className="break-words font-heading text-[1.75rem] font-bold leading-tight">
        {scope.data.name}
      </h1>
      <ResourceListingEditLink kind={kind} resourceRef={resourceRef} />
      <ResourceListingPanel kind={kind} resourceRef={resourceRef} showPoolReview />
    </div>
  );
}

export function ResourceListingEditLink({ kind, resourceRef }: ListingResource) {
  const data = useListingScope(kind, resourceRef)?.data;
  if (!data?.canEdit) return null;
  // Pool's editor sends the reviewed edit version. Other editors can
  // submit new changes after the existing draft is resolved or discarded.
  if (kind !== "pool" && data.review?.action === "edit" && data.review.status !== "approved")
    return null;
  const edit = <Trans>Edit details</Trans>;
  return (
    <Button asChild variant="outline" tap>
      {kind === "want" ? (
        <Link to="/wallet/wants/$wantId/edit" params={{ wantId: resourceRef }}>
          {edit}
        </Link>
      ) : kind === "post" ? (
        <Link to="/posts/$reportId/edit" params={{ reportId: resourceRef }}>
          {edit}
        </Link>
      ) : kind === "catalog" ? (
        <Link to="/catalogs/$catalogId" params={{ catalogId: resourceRef }} search={{ edit: true }}>
          {edit}
        </Link>
      ) : kind === "pool" ? (
        <Link
          to="/pools/$poolAddress"
          params={{ poolAddress: resourceRef }}
          search={{ tab: "info", tool: "details" }}
        >
          {edit}
        </Link>
      ) : (
        <Link
          to="/vouchers/$voucherAddress"
          params={{ voucherAddress: resourceRef }}
          search={{ tab: "info" }}
        >
          {edit}
        </Link>
      )}
    </Button>
  );
}

function ListingActions({
  kind,
  resourceRef,
  data,
  review,
  checking,
  refresh,
}: ListingResource & {
  data: ResourceListingDetail;
  review: ResourceListingDetail["review"];
  checking: boolean;
  refresh: () => void;
}) {
  const client = useQueryClient();
  const [action, setAction] = useState<ListingAction | null>(null);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [acknowledged, setAcknowledged] = useState<string>();
  const [displaySymbol, setDisplaySymbol] = useState("");
  const financial = kind === "pool" || kind === "voucher";
  const auth = useAuthStatus();
  const checkBalances = action === "retire" && financial && data.canRetire;
  const balances = useQuery(
    retirementPreviewQueryOptions(
      retirementClient,
      kind === "voucher" ? "voucher" : "pool",
      resourceRef,
      checkBalances && auth.isAuthenticated ? (auth.session?.address ?? "") : "",
    ),
  );
  const checked = balances.isSuccess ? balances.data : null;
  const balanceKey = checked
    ? `${checked.ownerAddress}:${checked.blockNumber}:${checked.amountOutsideOwnerRaw ?? checked.positiveTokenCount}`
    : undefined;
  const confirmedBalances = balanceKey !== undefined && balanceKey === acknowledged;
  const isEdit = review?.action === "edit";
  const isRetirement = action === "retire" || action === "restore";
  const mutation = useMutation({
    mutationFn: (submit: ListingAction | "resubmit") => {
      switch (submit) {
        case "retire":
          return regionsClient.retireResourceListing(kind, resourceRef, {
            reason: reason.trim(),
            acknowledgeBalances: financial && confirmedBalances,
          });
        case "restore":
          return regionsClient.restoreResourceListing(kind, resourceRef, {
            reason: reason.trim(),
            ...(displaySymbol ? { displaySymbol } : {}),
          });
        default:
          if (!review) throw new Error("Missing listing review");
          if (submit === "discard") {
            return regionsClient.discardResourceListing(kind, resourceRef, review.id);
          }
          if (submit === "resubmit") {
            if (!data.preview) throw new Error("Missing listing preview");
            return regionsClient.resubmitResourceListing(
              kind,
              resourceRef,
              review.id,
              data.preview.policyVersion,
            );
          }
          return regionsClient.decideResourceListing(kind, resourceRef, {
            version: review.id,
            status: submit === "approve" ? "approved" : "denied",
            reason: submit === "deny" ? reason.trim() : undefined,
            confirmSelfReview: submit === "approve" && confirmed,
          });
      }
    },
    onSuccess: (_, submit) => {
      setAction(null);
      void client.invalidateQueries({ queryKey: listingReviewKeys.all });
      if (submit === "approve" || submit === "retire" || submit === "restore") {
        for (const key of [
          marketMapKeys.all,
          marketplaceKeys.all,
          publicProfileKeys.all,
          resourceLimitKeys.all,
          poolKeys.all,
          voucherKeys.all,
          offeringKeys.all,
          catalogKeys.all,
          wantKeys.all,
          reportKeys.all,
          retirementKeys.all,
        ])
          void client.invalidateQueries({ queryKey: key });
      }
    },
  });
  function choose(next: ListingAction) {
    mutation.reset();
    setReason("");
    setConfirmed(false);
    setAcknowledged(undefined);
    setDisplaySymbol("");
    setAction(next);
  }

  const needsConfirmation = action === "approve" && data.selfReview;
  const symbolConflict = action === "restore" && isVoucherDisplaySymbolConflict(mutation.error);
  const needsReason = action === "deny" || isRetirement;
  const blocked =
    checking ||
    (needsReason && !reason.trim()) ||
    (needsConfirmation && !confirmed) ||
    (checkBalances &&
      (!checked?.active ||
        balances.isFetching ||
        (checked.hasPositiveBalances && !confirmedBalances))) ||
    (symbolConflict && !/^[A-Z0-9]{3,6}$/.test(displaySymbol));
  const editableDecision = data.canDecide && review?.status === "pending";

  return (
    <section className="space-y-3 border border-border bg-card p-4">
      <SectionHeading>
        {review?.status === "pending" ? (
          isEdit ? (
            <Trans>Listing changes awaiting approval</Trans>
          ) : (
            <Trans>Pending listing approval</Trans>
          )
        ) : review?.status === "denied" ? (
          isEdit ? (
            <Trans>Listing changes denied</Trans>
          ) : (
            <Trans>Listing denied</Trans>
          )
        ) : data.canRestore ? (
          <Trans>Retired listing</Trans>
        ) : review ? (
          <Trans>Listing approved</Trans>
        ) : (
          <Trans>Manage listing</Trans>
        )}
      </SectionHeading>
      {review?.regionName ? <p className="text-sm">{review.regionName}</p> : null}
      {review?.denialReason ? (
        <p dir="auto" className="whitespace-pre-wrap break-words text-sm">
          {review.denialReason}
        </p>
      ) : null}
      {review && !checking && (data.proposed || data.published) ? (
        <ListingChanges
          published={isEdit ? data.published : null}
          proposed={data.proposed ?? data.published}
        />
      ) : null}
      {checking && review ? (
        <p role="status" className="text-sm text-muted-foreground">
          <Trans>Checking listing review…</Trans>
        </p>
      ) : null}
      {!action ? (
        <div className="flex flex-wrap gap-2">
          {editableDecision ? (
            <>
              <Button tap disabled={checking} onClick={() => choose("approve")}>
                {isEdit ? <Trans>Approve changes</Trans> : <Trans>Approve listing</Trans>}
              </Button>
              <Button variant="outline" tap disabled={checking} onClick={() => choose("deny")}>
                {isEdit ? <Trans>Deny changes</Trans> : <Trans>Deny listing</Trans>}
              </Button>
            </>
          ) : null}
          {review && data.canResubmit && data.preview ? (
            <Button
              variant="outline"
              tap
              disabled={checking}
              pending={mutation.isPending}
              onClick={() => mutation.mutate("resubmit")}
            >
              <Trans>Resubmit for approval</Trans>
            </Button>
          ) : null}
          {review && data.canDiscard ? (
            <Button variant="outline" tap disabled={checking} onClick={() => choose("discard")}>
              <Trans>Discard proposed changes</Trans>
            </Button>
          ) : null}
          {data.canRetire ? (
            <Button variant="outline" tap disabled={checking} onClick={() => choose("retire")}>
              <Trans>Retire listing</Trans>
            </Button>
          ) : null}
          {data.canRestore ? (
            <Button variant="outline" tap disabled={checking} onClick={() => choose("restore")}>
              <Trans>Restore listing</Trans>
            </Button>
          ) : null}
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const stillAllowed =
              action === "retire"
                ? data.canRetire
                : action === "restore"
                  ? data.canRestore
                  : action === "discard"
                    ? data.canDiscard
                    : editableDecision;
            if (stillAllowed && !blocked && !mutation.isPending) mutation.mutate(action);
          }}
        >
          {action === "retire" ? (
            <p className="text-sm">
              <Trans>Retire this listing and hide it from public discovery?</Trans>
            </p>
          ) : null}
          {action === "restore" ? (
            <p className="text-sm">
              <Trans>Restore this listing?</Trans>
            </p>
          ) : null}
          {action === "approve" && !needsConfirmation ? (
            <p className="text-sm">
              <Trans>Publish this version of the listing?</Trans>
            </p>
          ) : null}
          {action === "discard" ? (
            <p className="text-sm">
              <Trans>Discard these proposed changes? The current listing stays as it is.</Trans>
            </p>
          ) : null}
          {needsReason ? (
            <label className="grid gap-1 text-sm">
              {action === "deny" ? <Trans>Reason for denial</Trans> : <Trans>Reason</Trans>}
              <Textarea
                value={reason}
                required
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          ) : null}
          {checkBalances ? (
            balances.isError ? (
              <div role="alert" className="space-y-2 text-sm">
                <p>
                  <Trans>Could not check balances.</Trans>
                </p>
                <Button
                  tap
                  variant="outline"
                  type="button"
                  pending={balances.isFetching}
                  onClick={() => void balances.refetch()}
                >
                  <Trans>Retry</Trans>
                </Button>
              </div>
            ) : checked ? (
              <>
                <RetirementBalanceSummary preview={checked} />
                {checked.hasPositiveBalances ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={confirmedBalances}
                      disabled={balances.isFetching}
                      onChange={(event) =>
                        setAcknowledged(event.target.checked ? balanceKey : undefined)
                      }
                    />
                    <Trans>I understand that any remaining funds stay on chain.</Trans>
                  </label>
                ) : null}
              </>
            ) : (
              <p role="status" className="text-sm text-muted-foreground">
                <Trans>Checking balances…</Trans>
              </p>
            )
          ) : null}
          {needsConfirmation ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              <Trans>Confirm approval of my own listing</Trans>
            </label>
          ) : null}
          {symbolConflict ? (
            <label className="grid gap-1 text-sm">
              <Trans>Choose a different voucher symbol</Trans>
              <Input
                dir="ltr"
                className="font-mono"
                value={displaySymbol}
                required
                minLength={3}
                maxLength={6}
                onChange={(event) => setDisplaySymbol(event.target.value.toUpperCase())}
              />
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              variant={action === "retire" || action === "discard" ? "destructive" : "default"}
              tap
              type="submit"
              pending={mutation.isPending}
              disabled={blocked}
            >
              {action === "approve" ? (
                <Trans>Confirm approval</Trans>
              ) : action === "deny" ? (
                <Trans>Confirm denial</Trans>
              ) : action === "discard" ? (
                <Trans>Confirm discard</Trans>
              ) : (
                <Trans>Confirm</Trans>
              )}
            </Button>
            <Button
              variant="outline"
              tap
              type="button"
              disabled={mutation.isPending}
              onClick={() => {
                mutation.reset();
                setAction(null);
              }}
            >
              <Trans>Cancel</Trans>
            </Button>
          </div>
        </form>
      )}
      {mutation.isError && !symbolConflict ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>
            <Trans>Couldn’t save this listing decision. Refresh the review and try again.</Trans>
          </p>
          <Button
            variant="outline"
            tap
            onClick={() => {
              mutation.reset();
              setAction(null);
              refresh();
            }}
          >
            <Trans>Refresh review</Trans>
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function ListingChanges({
  published,
  proposed,
}: Pick<ResourceListingDetail, "published" | "proposed">) {
  const { t } = useLingui();
  const labels: Record<string, string> = {
    name: t`Name`,
    title: t`Title`,
    description: t`Description`,
    body: t`Content`,
    locationName: t`Location`,
    pin: t`Map pin`,
    tags: t`Tags`,
    imageUrl: t`Image`,
    iconUrl: t`Image`,
    bannerUrl: t`Banner`,
    images: t`Images`,
    displaySymbol: t`Symbol`,
    terms: t`Terms`,
    attachments: t`Attachments`,
    vouchers: t`Vouchers`,
    pools: t`Pools`,
    startsAt: t`Start date`,
    expiresAt: t`End date`,
    periodFrom: t`Start date`,
    periodTo: t`End date`,
    members: t`Catalog members`,
  };
  return (
    <dl className="divide-y divide-border text-sm">
      {resourceListingChanges(published, proposed).map(({ field, before, after }) => (
        <div key={field} className="space-y-1 py-2">
          <dt className="font-semibold">
            {labels[field] ?? field.replace(/([a-z])([A-Z])/g, "$1 $2")}
          </dt>
          <dd className={published ? "grid grid-cols-2 gap-2" : undefined}>
            {published ? (
              <div className="min-w-0 space-y-1">
                <p className="text-xs text-muted-foreground">
                  <Trans>Published</Trans>
                </p>
                <ListingValue field={field} value={before} />
              </div>
            ) : null}
            <div className="min-w-0 space-y-1">
              {published ? (
                <p className="text-xs text-muted-foreground">
                  <Trans>Proposed</Trans>
                </p>
              ) : null}
              <ListingValue field={field} value={after} />
            </div>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ListingValue({ field, value }: { field: string; value: unknown }) {
  if (value == null || value === "") return <span>—</span>;
  if (Array.isArray(value)) {
    if (!value.length) return <span>—</span>;
    if (field === "pin" && typeof value[0] === "number" && typeof value[1] === "number") {
      return (
        <span dir="ltr" className="font-mono">
          {value[1]}, {value[0]}
        </span>
      );
    }
    return (
      <ul className="space-y-1">
        {value.map((item, index) => (
          // The before/after columns never reorder within a given review version.
          // oxlint-disable-next-line react/no-array-index-key
          <li key={index}>
            <ListingValue field={field} value={item} />
          </li>
        ))}
      </ul>
    );
  }
  if (typeof value === "object") {
    return (
      <ul className="space-y-1">
        {Object.entries(value)
          .filter(([, item]) => item != null && item !== "")
          .map(([key, item]) => (
            <li key={key}>
              <ListingValue
                field={field === "images" && key === "url" ? "imageUrl" : key}
                value={item}
              />
            </li>
          ))}
      </ul>
    );
  }
  if (typeof value === "string" && /(?:image|icon|banner)Url$/i.test(field) && isHttpUrl(value)) {
    return (
      <img
        className="max-h-32 max-w-full object-contain"
        src={value}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
      />
    );
  }
  return (
    <span dir="auto" className="whitespace-pre-wrap break-words">
      {typeof value === "string" || typeof value === "number" || typeof value === "boolean"
        ? `${value}`
        : "—"}
    </span>
  );
}
