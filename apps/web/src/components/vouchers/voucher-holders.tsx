import { BackendApiError } from "@clc/api/client/errors";
import type { VoucherHolder, VoucherHoldersPage } from "@clc/api/features/market/client";
import {
  voucherHolderSignerProfilesQueryOptions,
  voucherHoldersQueryOptions,
} from "@clc/api/features/market/queries";
import { formatVoucherAddress } from "@clc/core/features/catalog/logic";
import { isAdminRole, isRegionalAdminRole } from "@clc/core/features/users/roles";
import { formatTokenAmount, formatTokenAmountFixed } from "@clc/core/features/wallet/logic";
import { Trans, useLingui } from "@lingui/react/macro";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { RiUserLine } from "react-icons/ri";
import { MessageButton } from "#/components/messaging/message-button";
import { ProfileChooserButton, ProfileChoices } from "#/components/profile/resource-profile-button";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import type { AuthStatus } from "#/features/auth/hooks/use-auth-status";
import { marketClient } from "#/lib/api/market";

const PREVIEW_SIZE = 5;

type HolderAccess = { viewer: string; chainId: number };

/** UI hint only. The private endpoint independently verifies access on every page. */
export function voucherHolderAccess(
  auth: Pick<AuthStatus, "isAuthenticated" | "session">,
  chainId: number | null | undefined,
  canManage: boolean,
  canViewHolders = false,
): HolderAccess | undefined {
  const { address, accountLifecycle = "ACTIVE", role } = auth.session ?? {};
  const authorizedStaff = canViewHolders && (isAdminRole(role) || isRegionalAdminRole(role));
  if (
    !auth.isAuthenticated ||
    !address ||
    accountLifecycle !== "ACTIVE" ||
    !chainId ||
    !(canManage || authorizedStaff)
  ) {
    return undefined;
  }
  return { viewer: address.toLowerCase(), chainId };
}

/** Map surfaces only expose a link; they never mount the holders query. */
export function VoucherHoldersLink({ address }: { address: string }) {
  return (
    <Button asChild variant="outline" tap>
      <Link
        to="/vouchers/$voucherAddress"
        params={{ voucherAddress: address }}
        search={{ from: "market", tab: "holders" }}
      >
        <Trans>View holders</Trans>
      </Link>
    </Button>
  );
}

type VoucherHoldersProps = {
  address: string;
  access: HolderAccess;
  open: boolean;
  all: boolean;
};

export function VoucherHolders(props: VoucherHoldersProps) {
  const { access, address } = props;
  return (
    <VoucherHoldersPreview
      key={`${access.viewer}:${access.chainId}:${address.toLowerCase()}`}
      {...props}
    />
  );
}

function VoucherHoldersPreview({ open, all, address, access }: VoucherHoldersProps) {
  const [requested, setRequested] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const entry = useRef<HTMLDivElement>(null);
  const shouldLoad = open || all || requested;
  useEffect(() => {
    if (shouldLoad || !entry.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(({ isIntersecting }) => isIntersecting)) {
        setRequested(true);
        observer.disconnect();
      }
    });
    observer.observe(entry.current);
    return () => observer.disconnect();
  }, [shouldLoad]);

  if (!shouldLoad) {
    return (
      <div ref={entry}>
        <Button type="button" variant="outline" tap onClick={() => setRequested(true)}>
          <Trans>View holders</Trans>
        </Button>
      </div>
    );
  }
  if (revoked) {
    return <HoldersError onRetry={() => setRevoked(false)} />;
  }
  return (
    <VoucherHolderBalances
      address={address}
      access={access}
      all={all}
      onAccessLost={() => setRevoked(true)}
    />
  );
}

function VoucherHolderBalances({
  address,
  access,
  all,
  onAccessLost,
}: Omit<VoucherHoldersProps, "open"> & { onAccessLost: () => void }) {
  const query = useInfiniteQuery(
    voucherHoldersQueryOptions(marketClient, access.viewer, access.chainId, address),
  );
  const denied =
    query.error instanceof BackendApiError &&
    (query.error.status === 401 || query.error.status === 403);
  useEffect(() => {
    if (denied) onAccessLost();
  }, [denied, onAccessLost]);

  // Immediately hide retained rows on a denied next page. The parent then
  // unmounts the private observer, so gcTime=0 discards its cached pages.
  if (denied) return null;
  if (query.isPending) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner /> <Trans>Loading…</Trans>
      </p>
    );
  }
  if (!query.data) {
    return <HoldersError pending={query.isFetching} onRetry={() => void query.refetch()} />;
  }

  const first = query.data.pages[0];
  const holders = all
    ? query.data.pages.flatMap(({ items }) => items)
    : first.items.slice(0, PREVIEW_SIZE);
  if (!holders.length) {
    return (
      <p className="border border-border bg-card p-4 text-sm text-muted-foreground">
        <Trans>No indexed holder balances yet.</Trans>
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        <Trans>Balances may lag behind the blockchain.</Trans>
      </p>
      <ul className="divide-y divide-border border border-border bg-card">
        {holders.map((holder) => (
          <HolderRow
            key={holder.address}
            holder={holder}
            voucher={first}
            voucherAddress={address}
            access={access}
          />
        ))}
      </ul>
      {!all && (first.items.length > PREVIEW_SIZE || first.nextCursor) ? (
        <Button asChild variant="outline" tap>
          <Link
            from="/vouchers/$voucherAddress"
            to="/vouchers/$voucherAddress"
            params={{ voucherAddress: address }}
            search={(previous) => ({ ...previous, tab: "holders", holderView: "all" })}
            resetScroll={false}
          >
            <Trans>View all</Trans>
          </Link>
        </Button>
      ) : null}
      {all && query.hasNextPage ? (
        query.isFetchNextPageError ? (
          <HoldersError
            pending={query.isFetchingNextPage}
            onRetry={() => void query.fetchNextPage()}
          />
        ) : (
          <Button
            type="button"
            variant="outline"
            tap
            pending={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            <Trans>Load more</Trans>
          </Button>
        )
      ) : null}
    </div>
  );
}

function HolderRow({
  holder,
  voucher,
  voucherAddress,
  access,
}: {
  holder: VoucherHolder;
  voucher: Pick<VoucherHoldersPage, "decimals" | "symbol">;
  voucherAddress: string;
  access: HolderAccess;
}) {
  const { i18n } = useLingui();
  const exact = formatTokenAmount(holder.balanceRaw, voucher.decimals, voucher.decimals);
  const fractionDigits = exact.split(".")[1]?.length ?? 0;
  const balance = formatTokenAmountFixed(
    holder.balanceRaw,
    voucher.decimals,
    fractionDigits,
    i18n.locales?.[0] ?? i18n.locale,
  );
  const isSelf = holder.address.toLowerCase() === access.viewer;
  const isPool = holder.holderKind === "pool";
  const isMultisig = holder.holderKind === "multisig";
  const canMessage = holder.canMessage && !isSelf;
  const hasProfile = isMultisig ? holder.hasPublicSignerProfiles : holder.hasPublicProfile;
  return (
    <li className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 grow basis-36 [overflow-wrap:anywhere]">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
          {holder.displayName ? (
            <bdi>{holder.displayName}</bdi>
          ) : (
            <bdi dir="ltr" className="font-mono" title={holder.address}>
              {formatVoucherAddress(holder.address)}
            </bdi>
          )}
          {isSelf ? (
            <Badge variant="muted" size="sm">
              <Trans>This is you</Trans>
            </Badge>
          ) : null}
          {isPool ? (
            <Badge variant="muted" size="sm">
              <Trans>Pool</Trans>
            </Badge>
          ) : null}
          {isMultisig ? (
            <Badge variant="muted" size="sm">
              <Trans>Multisig</Trans>
            </Badge>
          ) : null}
        </p>
        <p className="text-sm">
          <bdi className="font-heading font-semibold tracking-tight">{balance}</bdi>{" "}
          <bdi dir="ltr" className="font-mono text-muted-foreground">
            {voucher.symbol}
          </bdi>
        </p>
      </div>
      {isPool ? (
        <Button asChild variant="outline" tap>
          <Link to="/pools/$poolAddress" params={{ poolAddress: holder.address }}>
            <Trans>View</Trans>
          </Link>
        </Button>
      ) : canMessage || hasProfile ? (
        <div className="flex flex-wrap gap-2">
          {canMessage ? <MessageButton recipientAddress={holder.address} /> : null}
          {hasProfile ? (
            isMultisig ? (
              <ProfileChooserButton>
                {(close) => (
                  <HolderSignerProfiles
                    address={voucherAddress}
                    safeAddress={holder.address}
                    access={access}
                    onSelect={close}
                  />
                )}
              </ProfileChooserButton>
            ) : (
              <Button asChild variant="outline" tap>
                <Link to="/profiles/$address" params={{ address: holder.address }}>
                  <RiUserLine aria-hidden="true" />
                  <Trans>Profile</Trans>
                </Link>
              </Button>
            )
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function HolderSignerProfiles({
  address,
  safeAddress,
  access,
  onSelect,
}: {
  address: string;
  safeAddress: string;
  access: HolderAccess;
  onSelect: () => void;
}) {
  const query = useQuery(
    voucherHolderSignerProfilesQueryOptions(
      marketClient,
      access.viewer,
      access.chainId,
      address,
      safeAddress,
    ),
  );
  return <ProfileChoices query={query} onSelect={onSelect} />;
}

function HoldersError({ pending, onRetry }: { pending?: boolean; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-3 border border-border bg-card p-4 text-sm">
      <p>
        <Trans>Couldn't load voucher holders.</Trans>
      </p>
      <Button type="button" variant="outline" tap pending={pending} onClick={onRetry}>
        <Trans>Retry</Trans>
      </Button>
    </div>
  );
}
