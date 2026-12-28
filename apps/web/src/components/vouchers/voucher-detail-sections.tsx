import { MinimumTermsLink } from "#/components/minimum-terms-link";
import type { MarketVoucherDetail } from "@clc/api/features/market/client";
import type { VoucherRef } from "@clc/core/features/catalog/logic";
import { formatVoucherRate } from "@clc/core/features/market/logic";
import { isAdminRole } from "@clc/core/features/users/roles";
import { formatTokenAmount, isVoucherCreationTransfer } from "@clc/core/features/wallet/logic";
import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { Suspense, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import {
  RiArrowLeftDownLine,
  RiArrowRightUpLine,
  RiNavigationLine,
  RiSparkling2Line,
} from "react-icons/ri";
import { useConnection } from "wagmi";

import { ReportList } from "#/components/reports/report-list";
import { ResourceListingPanel } from "#/components/regions/resource-listing-panel";
import { useListingScope } from "#/components/regions/resource-listing-scope";
import { AuthenticatedDetailsGate } from "#/components/auth/authenticated-details-gate";
import { VoucherReviewsPanel } from "#/components/reviews/voucher-reviews-panel";
import { Button } from "#/components/ui/button";
import { ResourceQuotaTitle } from "#/components/resource-usage";
import { LocationMap } from "#/components/ui/location-map.lazy";
import { SectionHeading } from "#/components/ui/section-heading";
import { Skeleton } from "#/components/ui/skeleton";
import { RecipientIdentityLabel } from "#/components/wallet/recipient-identity-label";
import { TransferDetailsSheet, type TransferDetails } from "#/components/wallet";
import {
  type AssetOwnerInfo,
  useAssetOwnerInfo,
} from "#/features/ownership/hooks/use-asset-owner-info";
import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { useResourceUsage } from "#/hooks/use-resource-usage";
import { useVoucherReportsInfinite } from "#/features/home/hooks/use-reports";
import { useVoucherTransfers } from "#/features/wallet/hooks/use-voucher-transfers";
import {
  formatTransferDate,
  formatTransferUnitValue,
} from "#/features/wallet/logic/transfer-display";
import { openDefaultMaps } from "#/lib/default-maps";
import { cn } from "#/lib/utils";
import { VoucherAbout } from "./voucher-about";
import { VoucherContractActionsPanel } from "./voucher-contract-actions-panel";
import { voucherHolderAccess, VoucherHolders, VoucherHoldersLink } from "./voucher-holders";
import { VoucherOfferingsPanel } from "./voucher-offerings-panel";
import { VoucherWantsPanel } from "./voucher-wants-panel";

export type VoucherDetailSection =
  | "offerings"
  | "wants"
  | "activity"
  | "info"
  | "reviews"
  | "posts"
  | "holders";

type TxKind = "in" | "out";

const TX_ICON: Record<TxKind, ReactNode> = {
  in: <RiArrowLeftDownLine className="size-3.5" aria-hidden="true" />,
  out: <RiArrowRightUpLine className="size-3.5" aria-hidden="true" />,
};

const TX_ICON_CLASS: Record<TxKind, string> = {
  in: "text-primary",
  out: "text-destructive",
};

/**
 * The complete content below a voucher's identity summary. The page and map
 * sheet intentionally render this exact component so management, pagination,
 * and interaction behavior cannot drift between the two surfaces.
 */
export function VoucherDetailSections({
  address,
  detail,
  symbol,
  name,
  decimals,
  ownerAddress,
  chainId,
  voucherUoa,
  dataPending,
  privateInfo,
  holders,
  headingLevel = 2,
  idPrefix = "voucher-section",
  className,
}: {
  address: string;
  detail: MarketVoucherDetail | undefined;
  symbol: string;
  name: string;
  decimals?: number;
  ownerAddress: string | null;
  chainId: number | null;
  voucherUoa: string | null;
  dataPending: boolean;
  holders: { mode: "page"; open: boolean; all: boolean } | { mode: "link" };
  privateInfo?: {
    isPending: boolean;
    isError: boolean;
    isFetching: boolean;
    retry: () => void;
  };
  headingLevel?: 2 | 3;
  idPrefix?: string;
  className?: string;
}) {
  const { t } = useLingui();
  const auth = useAuthStatus();
  const listing = useListingScope("voucher", address);
  const { address: walletAddress } = useConnection();
  const ownerInfo = useAssetOwnerInfo(address ?? "", detail?.ownerAddress);
  const holderAccess = voucherHolderAccess(
    auth,
    detail?.chainId,
    ownerInfo.canManage,
    detail?.canViewHolders,
  );
  const canEditDetails =
    auth.isAuthenticated &&
    !!detail &&
    (isAdminRole(auth.session?.role) ||
      (!!auth.session?.address && !!detail.ownerAddress && ownerInfo.canManage));
  const reportVoucher: VoucherRef | undefined =
    chainId && address ? { chainId, address: address as VoucherRef["address"] } : undefined;
  const usage = useResourceUsage(canEditDetails, address);

  return (
    <div className={cn("space-y-8 pb-6", className)}>
      <ResourceListingPanel kind="voucher" resourceRef={address} />
      <VoucherSection
        id="offerings"
        accessibleTitle={t`Offerings`}
        title={
          canEditDetails ? (
            <ResourceQuotaTitle
              quota={usage.data?.offers}
              pending={usage.isPending}
              error={usage.isError}
            >
              <Trans>Offerings</Trans>
            </ResourceQuotaTitle>
          ) : (
            <Trans>Offerings</Trans>
          )
        }
        {...{ idPrefix, headingLevel }}
      >
        <VoucherOfferingsPanel
          key={address}
          voucherAddress={address}
          voucherSymbol={symbol}
          voucherUoa={voucherUoa}
          ownerAddress={ownerAddress}
          openVoucherPageAction="close"
          presentation="section"
          manualPageSize={3}
          autoLoadMore={false}
        />
      </VoucherSection>

      <VoucherSection id="wants" title={<Trans>Wants</Trans>} {...{ idPrefix, headingLevel }}>
        <VoucherWantsPanel key={address} address={address} />
      </VoucherSection>

      <VoucherSection id="reviews" title={<Trans>Reviews</Trans>} {...{ idPrefix, headingLevel }}>
        <VoucherReviewsPanel key={address} address={address} presentation="section" />
      </VoucherSection>

      <VoucherSection id="posts" title={<Trans>Posts</Trans>} {...{ idPrefix, headingLevel }}>
        <VoucherPostsPanel
          voucher={reportVoucher}
          voucherName={name}
          voucherDataPending={dataPending}
          canWritePost={canEditDetails}
        />
      </VoucherSection>

      <VoucherSection id="info" title={<Trans>Info</Trans>} {...{ idPrefix, headingLevel }}>
        <AuthenticatedDetailsGate guestContent={<MinimumTermsLink kind="voucher" />}>
          <AuthenticatedVoucherInfo
            address={address}
            symbol={symbol}
            decimals={decimals}
            ownerAddress={ownerAddress}
            walletAddress={walletAddress}
            viewerAddress={auth.session?.address}
            canEditDetails={canEditDetails || listing?.data?.canEdit === true}
            detail={detail}
            privateInfo={privateInfo}
            ownerInfo={ownerInfo.info}
          />
        </AuthenticatedDetailsGate>
      </VoucherSection>

      <VoucherSection id="activity" title={<Trans>Activity</Trans>} {...{ idPrefix, headingLevel }}>
        <VoucherActivityPanel contractAddress={address} />
      </VoucherSection>

      {holderAccess ? (
        <VoucherSection
          id="holders"
          title={<Trans>Holders</Trans>}
          focus={holders.mode === "page" && holders.open}
          {...{ idPrefix, headingLevel }}
        >
          {holders.mode === "page" ? (
            <VoucherHolders
              address={address}
              access={holderAccess}
              open={holders.open}
              all={holders.all}
            />
          ) : (
            <VoucherHoldersLink address={address} />
          )}
        </VoucherSection>
      ) : null}
    </div>
  );
}

function AuthenticatedVoucherInfo({
  address,
  symbol,
  decimals,
  ownerAddress,
  walletAddress,
  viewerAddress,
  canEditDetails,
  detail,
  privateInfo,
  ownerInfo,
}: {
  address: string;
  symbol: string;
  decimals?: number;
  ownerAddress: string | null;
  walletAddress?: `0x${string}`;
  viewerAddress?: string;
  canEditDetails: boolean;
  detail: MarketVoucherDetail | undefined;
  ownerInfo?: AssetOwnerInfo;
  privateInfo?: {
    isPending: boolean;
    isError: boolean;
    isFetching: boolean;
    retry: () => void;
  };
}) {
  if (privateInfo?.isPending || !detail) {
    return (
      <div aria-busy="true" className="space-y-2 border border-border bg-card p-4">
        <Skeleton className="h-4 w-2/3 rounded-none" />
        <Skeleton className="h-4 w-1/2 rounded-none" />
      </div>
    );
  }
  if (privateInfo?.isError) {
    return (
      <div role="alert" className="space-y-3 border border-border bg-card p-4 text-sm">
        <p>
          <Trans>Couldn't load voucher information.</Trans>
        </p>
        <Button variant="outline" tap pending={privateInfo.isFetching} onClick={privateInfo.retry}>
          <Trans>Retry</Trans>
        </Button>
      </div>
    );
  }

  const info = detail;
  return (
    <VoucherInfoPanel
      rate={formatVoucherRate(info.voucherValue, info.voucherUoa)}
      symbol={info.symbol || symbol}
      description={info.description}
      contractAddress={info.address || address}
      email={info.email}
      website={info.website}
      phone={info.phone}
      terms={info.terms}
      issuerAddress={ownerAddress ?? info.ownerAddress}
      ownerInfo={ownerInfo}
      locationName={info.locationName}
      lat={info.lat}
      lng={info.lng}
      editable={canEditDetails ? info : null}
      contractActions={{
        tokenAddress: info.address || address,
        tokenSymbol: info.symbol || symbol,
        tokenDecimals: info.decimals ?? decimals,
        ownerAddress: ownerAddress ?? info.ownerAddress,
        walletAddress,
        requesterAddress: viewerAddress,
      }}
    />
  );
}

function VoucherSection({
  id,
  idPrefix,
  headingLevel,
  title,
  accessibleTitle,
  focus,
  children,
}: {
  id: VoucherDetailSection;
  idPrefix: string;
  headingLevel: 2 | 3;
  title: ReactNode;
  accessibleTitle?: string;
  focus?: boolean;
  children: ReactNode;
}) {
  const headingID = `${idPrefix}-${id}`;
  useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() => {
      const heading = document.getElementById(headingID);
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focus, headingID]);

  return (
    <section aria-label={accessibleTitle} aria-labelledby={accessibleTitle ? undefined : headingID}>
      <SectionHeading
        as={headingLevel === 2 ? "h2" : "h3"}
        id={headingID}
        tabIndex={-1}
        className="mb-3 scroll-mt-4 focus:outline-none"
      >
        {title}
      </SectionHeading>
      {children}
    </section>
  );
}

function VoucherPostsPanel({
  voucher,
  voucherName,
  voucherDataPending,
  canWritePost,
}: {
  voucher: VoucherRef | undefined;
  voucherName: string;
  voucherDataPending: boolean;
  canWritePost: boolean;
}) {
  const { t } = useLingui();
  const auth = useAuthStatus();
  const reportsQuery = useVoucherReportsInfinite(voucher, 3, auth.isAuthenticated && !!voucher);
  const reports = reportsQuery.data?.pages.flatMap((page) => page.reports) ?? [];

  let content: ReactNode;
  if (auth.isLoading || (auth.isAuthenticated && !voucher && voucherDataPending)) {
    content = (
      <div className="border border-border bg-card p-4 text-muted-foreground text-sm">
        <Trans>Loading posts…</Trans>
      </div>
    );
  } else if (!auth.isAuthenticated) {
    content = (
      <div className="border border-border bg-card p-4 text-muted-foreground text-sm">
        <Trans>Sign in to view posts.</Trans>
      </div>
    );
  } else if (!voucher) {
    content = (
      <div className="border border-border bg-card p-4 text-muted-foreground text-sm">
        <Trans>Posts aren't available for this voucher.</Trans>
      </div>
    );
  } else if (reportsQuery.isPending) {
    content = (
      <div className="border border-border bg-card p-4 text-muted-foreground text-sm">
        <Trans>Loading posts…</Trans>
      </div>
    );
  } else if (reportsQuery.isError) {
    content = (
      <div className="space-y-2 border border-border bg-card p-4">
        <p className="text-muted-foreground text-sm">
          <Trans>Couldn't load posts.</Trans>
        </p>
        <Button
          variant="outline"
          tap
          pending={reportsQuery.isFetching}
          onClick={() => void reportsQuery.refetch()}
        >
          <Trans>Try again</Trans>
        </Button>
      </div>
    );
  } else if (reports.length === 0) {
    content = (
      <div className="border border-border bg-card p-4 text-muted-foreground text-sm">
        <Trans>No posts yet.</Trans>
      </div>
    );
  } else {
    content = <ReportList reports={reports} ariaLabel={t`Posts`} />;
  }

  return (
    <div className="space-y-2">
      {canWritePost && voucher ? (
        <Button asChild tap className="w-full">
          <Link
            to="/posts/new"
            search={{ voucher: voucher.address, chainId: voucher.chainId, voucherName }}
          >
            <Trans>Write a post</Trans>
          </Link>
        </Button>
      ) : null}
      {content}
      {reportsQuery.hasNextPage ? (
        <Button
          variant="outline"
          tap
          className="w-full"
          pending={reportsQuery.isFetchingNextPage}
          onClick={() => void reportsQuery.fetchNextPage()}
        >
          {reportsQuery.isFetchingNextPage ? t`Loading…` : t`Load more`}
        </Button>
      ) : null}
    </div>
  );
}

function VoucherActivityPanel({ contractAddress }: { contractAddress: string }) {
  const { i18n } = useLingui();
  const [selectedTransfer, setSelectedTransfer] = useState<TransferDetails | null>(null);
  const {
    accountAddress,
    transfersQuery,
    transfers,
    visibleTransfers,
    hasMoreTransfers,
    loadMore,
  } = useVoucherTransfers(contractAddress);

  return (
    <>
      <div className="border border-border bg-card">
        {!accountAddress ? (
          <div className="p-3 text-muted-foreground text-sm">
            <Trans>Sign in to view activity.</Trans>
          </div>
        ) : null}
        {accountAddress && transfersQuery.isPending ? (
          <div className="p-3 text-muted-foreground text-sm">
            <Trans>Loading activity…</Trans>
          </div>
        ) : null}
        {accountAddress && transfersQuery.isError ? (
          <div className="space-y-2 p-3">
            <p className="text-muted-foreground text-sm">
              <Trans>Couldn't load activity.</Trans>
            </p>
            <Button
              variant="outline"
              tap
              pending={transfersQuery.isFetching}
              onClick={() => void transfersQuery.refetch()}
            >
              <Trans>Try again</Trans>
            </Button>
          </div>
        ) : null}
        {accountAddress &&
        transfersQuery.isSuccess &&
        transfers.length === 0 &&
        !transfersQuery.hasNextPage ? (
          <div className="p-3 text-muted-foreground text-sm">
            <Trans>No activity yet.</Trans>
          </div>
        ) : null}
        {visibleTransfers.map((transfer, index, list) => {
          const kind = transfer.direction === "IN" ? "in" : "out";
          const created = isVoucherCreationTransfer(transfer);
          const transferDate = formatTransferDate(transfer.dateBlock);
          const uoaLabel = formatTransferUnitValue(
            transfer.uoaValue,
            transfer.uoa,
            i18n.locales?.[0] ?? i18n.locale,
          );
          return (
            <button
              key={`${transfer.txHash}-${transfer.id}`}
              type="button"
              className={cn(
                "flex w-full items-center gap-2.5 p-3 text-start",
                index < list.length - 1 && "border-b border-border",
              )}
              onClick={() => setSelectedTransfer(transfer)}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center bg-muted",
                  created ? "text-foreground" : TX_ICON_CLASS[kind],
                )}
              >
                {created ? (
                  <RiSparkling2Line className="size-3.5" aria-hidden="true" />
                ) : (
                  TX_ICON[kind]
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">
                  {created ? (
                    <Trans>Created</Trans>
                  ) : transfer.direction === "IN" ? (
                    <Trans>Received</Trans>
                  ) : (
                    <Trans>Sent</Trans>
                  )}
                </span>
                <span className="block truncate text-muted-foreground text-xs">
                  {created ? (
                    <Trans>New supply</Trans>
                  ) : (
                    <>
                      {transfer.direction === "IN" ? <Trans>From</Trans> : <Trans>To</Trans>}{" "}
                      <RecipientIdentityLabel address={transfer.counterpartyAddress} />
                    </>
                  )}
                  {transferDate ? (
                    <>
                      <span aria-hidden="true"> · </span>
                      <time dateTime={transfer.dateBlock}>{transferDate}</time>
                    </>
                  ) : null}
                </span>
              </span>
              <span className="shrink-0 text-end font-mono text-xs font-semibold">
                <span className="block">
                  {formatTokenAmount(transfer.amount, transfer.tokenDecimals)}{" "}
                  {transfer.tokenSymbol}
                </span>
                {uoaLabel ? (
                  <span className="block text-muted-foreground">({uoaLabel})</span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {hasMoreTransfers ? (
        <Button
          variant="outline"
          tap
          className="w-full"
          pending={transfersQuery.isFetchingNextPage}
          onClick={loadMore}
        >
          {transfersQuery.isFetchingNextPage ? <Trans>Loading…</Trans> : <Trans>Load more</Trans>}
        </Button>
      ) : null}

      <TransferDetailsSheet
        transfer={selectedTransfer}
        open={selectedTransfer !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTransfer(null);
        }}
      />
    </>
  );
}

function VoucherInfoPanel({
  locationName,
  lat,
  lng,
  editable,
  contractActions,
  ...about
}: ComponentProps<typeof VoucherAbout> & {
  locationName: string | null;
  lat: number | null;
  lng: number | null;
  editable: MarketVoucherDetail | null;
  contractActions: Omit<ComponentProps<typeof VoucherContractActionsPanel>, "editable">;
}) {
  const hasCoordinates = typeof lat === "number" && typeof lng === "number";
  const locationLabel = locationName ?? (hasCoordinates ? `${lat}, ${lng}` : null);

  return (
    <div className="space-y-3">
      <VoucherContractActionsPanel {...contractActions} editable={editable} />
      <VoucherAbout {...about} />

      {locationLabel ? (
        <div className="border border-border bg-card p-4">
          <p className="text-sm font-semibold leading-snug">{locationLabel}</p>
          {hasCoordinates ? (
            <Suspense fallback={<Skeleton className="mt-3 h-36 w-full rounded-none" />}>
              <LocationMap lat={lat} lng={lng} className="mt-3 h-36 rounded-none border-0" />
            </Suspense>
          ) : null}
          <Button
            variant="outline"
            tap
            className="mt-3 w-full"
            onClick={() => openDefaultMaps({ label: locationName, lat, lng })}
          >
            <RiNavigationLine className="size-4" aria-hidden="true" />
            <Trans>Open in Maps</Trans>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
