import { marketMapKeys } from "@clc/api/features/market-map/queries";
import { marketplaceKeys } from "@clc/api/features/marketplace/queries";
import { poolKeys } from "@clc/api/features/pools/queries";
import {
  listingReviewKeys,
  poolListingReviewQueryOptions,
} from "@clc/api/features/regions/queries";
import { Trans } from "@lingui/react/macro";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "#/components/ui/button";
import { SectionHeading } from "#/components/ui/section-heading";
import { Textarea } from "#/components/ui/textarea";
import { regionsClient } from "#/lib/api/regions";
import { PoolEditComparison } from "./pool-edit-comparison";

export function PoolListingReview({ address, viewer }: { address: string; viewer: string }) {
  const query = useQuery(poolListingReviewQueryOptions(regionsClient, viewer, address));
  const client = useQueryClient();
  const [draft, setDraft] = useState<{ version: string; status: "approved" | "denied" } | null>(
    null,
  );
  const [discardVersion, setDiscardVersion] = useState<string>();
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const mutation = useMutation({
    mutationFn: (
      submit:
        | {
            version: string;
            status: "approved" | "denied";
            reason?: string;
            confirmSelfReview: boolean;
          }
        | { version: string; policyVersion: string }
        | { version: string; discard: true },
    ) =>
      "policyVersion" in submit
        ? regionsClient.resubmitPoolListing(address, submit.version, submit.policyVersion)
        : "discard" in submit
          ? regionsClient.discardPoolListingEdit(address, submit.version)
          : regionsClient.decidePoolListing(address, submit),
    onSuccess: (_, submit) => {
      setDiscardVersion(undefined);
      setDraft(null);
      setReason("");
      setConfirmed(false);
      void client.invalidateQueries({ queryKey: listingReviewKeys.all });
      void client.invalidateQueries({ queryKey: poolKeys.all });
      if ("status" in submit && submit.status === "approved") {
        void client.invalidateQueries({ queryKey: marketMapKeys.all });
        void client.invalidateQueries({ queryKey: marketplaceKeys.all });
      }
    },
  });

  if (query.isError) {
    return (
      <div className="space-y-2 border border-border bg-card p-3 text-sm" role="alert">
        <p>
          <Trans>Couldn’t check this listing’s review.</Trans>
        </p>
        <Button tap variant="outline" onClick={() => void query.refetch()}>
          <Trans>Retry</Trans>
        </Button>
      </div>
    );
  }
  const data = query.isRefetching ? undefined : query.data;
  if (!data)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        <Trans>Checking listing review…</Trans>
      </p>
    );
  const { review, preview } = data;
  const isEdit = review.action === "edit";
  const discarding = discardVersion === review.id;
  const decision = draft?.version === review.id ? draft.status : null;
  const startDecision = (status: "approved" | "denied") => {
    mutation.reset();
    setReason("");
    setConfirmed(false);
    setDraft({ version: review.id, status });
  };
  const self = decision === "approved" && data.selfReview;
  const blocked = decision === "denied" ? !reason.trim() : self && !confirmed;
  return (
    <section className="space-y-3 border border-border bg-card p-4">
      <SectionHeading>
        {isEdit ? (
          review.status === "denied" ? (
            <Trans>Listing changes denied</Trans>
          ) : (
            <Trans>Listing changes awaiting approval</Trans>
          )
        ) : review.status === "pending" ? (
          <Trans>Pending listing approval</Trans>
        ) : review.status === "denied" ? (
          <Trans>Listing denied</Trans>
        ) : (
          <Trans>Listing approved</Trans>
        )}
      </SectionHeading>
      {review.regionName ? <p className="text-sm">{review.regionName}</p> : null}
      {review.denialReason ? (
        <p className="whitespace-pre-wrap text-sm">{review.denialReason}</p>
      ) : null}
      {review.status !== "approved" && (!isEdit || data.pool?.active !== false) ? (
        <p className="text-sm text-muted-foreground">
          {isEdit ? (
            <Trans>The current Pool listing stays visible and available for swaps.</Trans>
          ) : (
            <Trans>This Pool is private while its listing is not approved.</Trans>
          )}{" "}
          <Link className="underline" to="/" search={{ tab: "activity", section: "helpdesk" }}>
            <Trans>Helpdesk</Trans>
          </Link>
        </p>
      ) : null}
      {data.proposed ? <PoolEditComparison published={data.pool} proposed={data.proposed} /> : null}
      {data.canDecide && !decision && !discarding ? (
        <div className="flex flex-wrap gap-2">
          <Button
            tap
            onClick={() => {
              startDecision("approved");
            }}
          >
            {isEdit ? <Trans>Approve changes</Trans> : <Trans>Approve listing</Trans>}
          </Button>
          <Button
            tap
            variant="outline"
            onClick={() => {
              startDecision("denied");
            }}
          >
            {isEdit ? <Trans>Deny changes</Trans> : <Trans>Deny listing</Trans>}
          </Button>
        </div>
      ) : null}
      {data.canDecide && decision ? (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!blocked && !mutation.isPending) {
              mutation.mutate({
                version: review.id,
                status: decision,
                reason: decision === "denied" ? reason.trim() : undefined,
                confirmSelfReview: confirmed,
              });
            }
          }}
        >
          {decision === "denied" ? (
            <label className="grid gap-1 text-sm">
              <Trans>Reason for denial</Trans>
              <Textarea
                maxLength={500}
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          ) : self ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              <Trans>Confirm approval of my own listing</Trans>
            </label>
          ) : (
            <p className="text-sm">
              {isEdit ? (
                <Trans>Publish these Pool listing changes?</Trans>
              ) : (
                <Trans>Approve this Pool’s listing?</Trans>
              )}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button tap type="submit" disabled={blocked} pending={mutation.isPending}>
              {decision === "denied" ? (
                <Trans>Confirm denial</Trans>
              ) : (
                <Trans>Confirm approval</Trans>
              )}
            </Button>
            <Button
              tap
              type="button"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => {
                mutation.reset();
                setDraft(null);
                setConfirmed(false);
              }}
            >
              <Trans>Cancel</Trans>
            </Button>
          </div>
        </form>
      ) : null}
      {data.canResubmit && preview ? (
        <Button
          tap
          variant="outline"
          pending={mutation.isPending}
          onClick={() =>
            mutation.mutate({ version: review.id, policyVersion: preview.policyVersion })
          }
        >
          <Trans>Resubmit for approval</Trans>
        </Button>
      ) : null}
      {data.canDiscard && !decision ? (
        discarding ? (
          <div className="space-y-2 text-sm">
            <p>
              <Trans>Discard these proposed changes? The current listing stays as it is.</Trans>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                tap
                variant="destructive"
                pending={mutation.isPending}
                onClick={() => mutation.mutate({ version: review.id, discard: true })}
              >
                <Trans>Confirm discard</Trans>
              </Button>
              <Button
                tap
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => setDiscardVersion(undefined)}
              >
                <Trans>Cancel</Trans>
              </Button>
            </div>
          </div>
        ) : (
          <Button
            tap
            variant="outline"
            onClick={() => {
              mutation.reset();
              setDiscardVersion(review.id);
            }}
          >
            <Trans>Discard proposed changes</Trans>
          </Button>
        )
      ) : null}
      {mutation.isError ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>
            <Trans>Couldn’t save this listing decision. Refresh the review and try again.</Trans>
          </p>
          <Button
            tap
            variant="outline"
            onClick={() => {
              mutation.reset();
              void query.refetch();
            }}
          >
            <Trans>Refresh review</Trans>
          </Button>
        </div>
      ) : null}
    </section>
  );
}
