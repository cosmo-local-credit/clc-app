import { adminUserQueryOptions } from "@clc/api/features/admin/queries";
import { formatVoucherAddress } from "@clc/core/features/catalog/logic";
import type { Region, TrustedRegionAccount } from "@clc/core/features/regions/logic";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getAddress, isAddress } from "viem";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { clcApi } from "#/lib/api";
import { errorMessage } from "#/lib/data-state";

export function RegionTrustedAccounts({
  region,
  onSaved,
}: {
  region: Region;
  onSaved: (region: Region) => void;
}) {
  const [kind, setKind] = useState<TrustedRegionAccount["kind"]>("account");
  const [address, setAddress] = useState("");
  const [found, setFound] = useState<string>();
  const [remove, setRemove] = useState<TrustedRegionAccount>();
  const lookup = useQuery(adminUserQueryOptions(clcApi.admin, found));
  const account = found && lookup.isSuccess ? lookup.data : undefined;
  const grants = region.trustedAccounts ?? [];
  const valid = isAddress(address.trim(), { strict: false });
  const active =
    account?.status === "APPROVED" && (!account.lifecycle || account.lifecycle === "ACTIVE");
  const update = useMutation({
    mutationFn: (
      action: { id: string } | { kind: TrustedRegionAccount["kind"]; address: string },
    ) =>
      "id" in action
        ? clcApi.regions.revokeTrust(region.id, action.id)
        : clcApi.regions.grantTrust(region.id, action.kind, action.address),
    onSuccess: (updated, action) => {
      onSaved(updated);
      if ("id" in action) setRemove(undefined);
      else {
        setAddress("");
        setFound(undefined);
      }
    },
  });

  return (
    <section
      aria-labelledby="region-trust-heading"
      className="space-y-3 border-t border-border pt-4"
    >
      <h3 id="region-trust-heading">Trusted accounts</h3>
      <p className="text-sm text-muted-foreground">
        These accounts bypass listing review for resources they own in this region. A Safe signer
        must be verified when submitting.
      </p>
      {grants.length ? (
        <ul className="divide-y divide-border border border-border">
          {grants.map((grant) => (
            <li
              key={grant.id}
              className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm"
            >
              <span>
                {grant.kind === "safe" ? "Safe" : (grant.username ?? "Account")}{" "}
                <span className="font-mono text-xs" title={grant.address}>
                  {formatVoucherAddress(grant.address as `0x${string}`)}
                </span>
              </span>
              <Button
                variant="outline"
                size="sm"
                aria-label={`Remove trust for ${grant.username ?? grant.address}`}
                disabled={update.isPending}
                onClick={() => {
                  update.reset();
                  setRemove(grant);
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No trusted accounts in this region.</p>
      )}
      {remove ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p>
            Remove trust for {remove.username ?? remove.address}? Published listings stay visible.
          </p>
          <Button
            variant="destructive"
            disabled={update.isPending}
            onClick={() => update.mutate({ id: remove.id })}
          >
            Confirm removal
          </Button>
          <Button
            variant="outline"
            disabled={update.isPending}
            onClick={() => setRemove(undefined)}
          >
            Cancel
          </Button>
        </div>
      ) : null}
      <form
        className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid || update.isPending) return;
          const target = getAddress(address.trim().toLowerCase());
          if (kind === "account") setFound(target);
          else update.mutate({ kind, address: target });
        }}
      >
        <label className="grid gap-1 text-sm">
          Trust type
          <select
            className="h-9 border border-input bg-card px-2"
            value={kind}
            disabled={update.isPending}
            onChange={(event) => {
              setKind(event.target.value === "safe" ? "safe" : "account");
              setFound(undefined);
              update.reset();
            }}
          >
            <option value="account">Account</option>
            <option value="safe">Safe multisig</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Trusted wallet address
          <Input
            value={address}
            disabled={update.isPending}
            placeholder="0x…"
            onChange={(event) => {
              setAddress(event.target.value);
              setFound(undefined);
              update.reset();
            }}
          />
        </label>
        <Button type="submit" variant="outline" disabled={!valid || update.isPending}>
          {kind === "account" ? "Find trusted account" : "Verify and trust Safe"}
        </Button>
      </form>
      {found && lookup.isPending ? (
        <p role="status" className="text-sm">
          Finding account…
        </p>
      ) : null}
      {found && lookup.isError ? (
        <p role="alert" className="text-sm">
          {errorMessage(lookup.error)}
        </p>
      ) : null}
      {found && lookup.isSuccess && !account ? (
        <p role="status" className="text-sm">
          No account was found for this wallet.
        </p>
      ) : null}
      {account ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p>{account.username || account.name || account.ethereumAddress}</p>
          {active ? (
            <Button
              type="button"
              disabled={update.isPending}
              onClick={() => update.mutate({ kind: "account", address: account.ethereumAddress })}
            >
              Trust account
            </Button>
          ) : (
            <p>Only approved active accounts can be trusted.</p>
          )}
        </div>
      ) : null}
      {update.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(update.error)}
        </p>
      ) : null}
    </section>
  );
}
