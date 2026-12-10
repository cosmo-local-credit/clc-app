import type { RetirementResourceType } from "@clc/api/features/retirement/client";
import { retirementPreviewQueryOptions } from "@clc/api/features/retirement/queries";
import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import { RetirementBalanceSummary } from "./retirement-balance-summary";

import { Button } from "#/components/ui/button";
import { Field } from "#/components/ui/field";
import { Textarea } from "#/components/ui/textarea";
import { useRequestRetirement } from "#/features/retirement/hooks/use-retirement-mutations";
import { retirementClient } from "#/lib/api/retirement";

export function RetirementRequestForm({
  type,
  address,
  viewer,
  onSubmitted,
}: {
  type: RetirementResourceType;
  address: string;
  viewer: string;
  onSubmitted: () => void;
}) {
  const { t } = useLingui();
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const preview = useQuery(retirementPreviewQueryOptions(retirementClient, type, address, viewer));
  const request = useRequestRetirement(type, address);
  const checked = preview.data;
  const canSubmit =
    !!checked?.active && !preview.isError && !preview.isFetching && reason.trim().length > 0;

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSubmit || request.isPending) return;
        request.mutate(reason, { onSuccess: onSubmitted });
      }}
    >
      {preview.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          <Trans>Checking balances…</Trans>
        </p>
      ) : preview.isError ? (
        <div role="alert" className="space-y-2">
          <p className="text-sm">
            <Trans>Could not check balances. Try again before submitting your request.</Trans>
          </p>
          <Button
            type="button"
            variant="outline"
            tap
            pending={preview.isFetching}
            onClick={() => void preview.refetch()}
          >
            <Trans>Retry</Trans>
          </Button>
        </div>
      ) : checked ? (
        <RetirementBalanceSummary preview={checked} owner />
      ) : null}

      <p className="text-sm">
        {type === "voucher" ? (
          <Trans>Are you sure you want to request retirement of this voucher?</Trans>
        ) : (
          <Trans>Are you sure you want to request retirement of this pool?</Trans>
        )}
      </p>
      <p className="text-sm text-muted-foreground">
        <Trans>An admin will review your request. It will stay active until approval.</Trans>
      </p>
      <p className="text-sm text-muted-foreground">
        <Trans>
          Retirement does not delete the voucher or pool from the blockchain. Existing balances and
          transaction history remain.
        </Trans>
      </p>
      {type === "pool" ? (
        <p className="text-sm text-muted-foreground">
          <Trans>You can still withdraw funds after the pool is retired.</Trans>
        </p>
      ) : null}
      <Field label={t`Reason for retirement`} htmlFor={reasonId}>
        <Textarea
          id={reasonId}
          required
          maxLength={2000}
          value={reason}
          disabled={request.isPending}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      {request.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {request.error.message}
        </p>
      ) : null}
      <Button
        type="submit"
        variant="destructive"
        tap
        className="w-full"
        disabled={!canSubmit}
        pending={request.isPending}
      >
        {request.isPending ? <Trans>Submitting request…</Trans> : <Trans>Request retirement</Trans>}
      </Button>
    </form>
  );
}
