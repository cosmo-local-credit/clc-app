import { MinimumTermsLink } from "#/components/minimum-terms-link";
import type { VoucherRef } from "@clc/core/features/catalog/logic";
import { isUnlisted } from "@clc/core/features/regions/logic";
import {
  ResourceListingPanel,
  ResourceListingUnavailable,
} from "#/components/regions/resource-listing-panel";
import { useLingui } from "@lingui/react/macro";
import { useSearch } from "@tanstack/react-router";
import { useId } from "react";

import { CreditHopsBadge } from "#/components/credit/credit-hops";
import { ManagerClosureNotice } from "#/components/closure/manager-closure-notice";
import { ResourceMessageButton } from "#/components/messaging/resource-owner-contact";
import { Button } from "#/components/ui/button";
import { SectionHeading } from "#/components/ui/section-heading";
import { TagBadge } from "#/components/ui/tag-badge";
import { VoucherHolders } from "#/components/vouchers/voucher-holders";
import { useMarketDistanceLabel } from "#/components/vouchers/voucher-labels";
import { useVoucherBalanceSummary } from "#/components/vouchers/voucher-summary";
import { VoucherTitleLabel } from "#/components/vouchers/voucher-title-label";
import { VoucherAvatar, WALLET_TOKEN_BY_ID, type WalletToken } from "#/components/wallet";
import { useDeskTrailLabel } from "#/desktop/trail";
import { DeskCanvas, DeskDetail, DeskTitleRow } from "#/desktop/ui/page";
import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { canReachPrivateRoutes } from "#/features/auth/logic/private-routes";
import { useDiscoveryDistanceOrigin } from "#/features/home/hooks/use-discovery-distance-origin";
import { useMarketVoucherDetail } from "#/features/home/hooks/use-market-voucher-detail";
import { useAssetOwner } from "#/features/ownership/hooks/use-asset-owner";
import { usePoolVouchersInfinite } from "#/features/pools/hooks/use-pool-vouchers";
import { poolVoucherToWalletToken } from "#/features/pools/logic/pool-voucher-display";
import { useAllAccountTokens } from "#/features/wallet/hooks/use-account-balances";
import { accountTokenToWalletToken } from "#/features/wallet/logic/account-token-display";
import { GUEST_STORAGE_OWNER } from "#/lib/storage/owner-tier-key";

import { VoucherActionCells } from "./detail/voucher-actions";
import { VoucherActivityDesk } from "./detail/voucher-activity";
import { VoucherCatalogButton } from "./detail/voucher-catalog-button";
import { useCanEditVoucher, VoucherInfoDesk } from "./detail/voucher-info";
import { VoucherOfferingsDesk } from "./detail/voucher-offerings";
import { VoucherPostsDesk } from "./detail/voucher-posts";
import { VoucherWantsDesk } from "./detail/voucher-wants";
import { VoucherReviewsDesk } from "./detail/voucher-reviews";
import {
  useVoucherSectionCounts,
  VoucherSectionNav,
  VoucherSectionRegion,
} from "./detail/voucher-section-nav";
import {
  VoucherBalanceLine,
  VoucherRatingLine,
  VoucherShareButton,
} from "./detail/voucher-section-bits";

/**
 * `.page.detail`: the summary, the action strip and Offerings, Reviews, Posts
 * and Activity in the main column; Info in the sticky 360px column beside it.
 * The one page heading identifies the voucher; each section brings its own
 * `SectionHeading`, and a sticky row of links jumps between them.
 */
export function VoucherDesk({ voucherAddress }: { voucherAddress: `0x${string}` }) {
  const { t } = useLingui();
  const infoHeadingId = useId();
  const sectionCounts = useVoucherSectionCounts();
  const search = useSearch({ strict: false }) as {
    poolAddress?: unknown;
    tab?: unknown;
    holderView?: unknown;
  };
  const poolAddress = typeof search.poolAddress === "string" ? search.poolAddress : undefined;
  const auth = useAuthStatus();
  const holdingsAddress = auth.isAuthenticated ? auth.session?.address : undefined;
  const tokensQuery = useAllAccountTokens(holdingsAddress);
  const poolVouchersQuery = usePoolVouchersInfinite(poolAddress);
  const normalizedVoucherAddress = voucherAddress.toLowerCase();
  const fetchedTokens = tokensQuery.tokens.map(accountTokenToWalletToken);
  const fetchedToken = fetchedTokens.find((item) => item.id === normalizedVoucherAddress);
  const poolVoucher = poolVouchersQuery.data?.pages
    .flatMap((page) => page.vouchers)
    .find(
      (voucher) =>
        voucher.tokenAddress.toLowerCase() === normalizedVoucherAddress ||
        voucher.id === voucherAddress,
    );
  const catalogToken = poolVoucher ? poolVoucherToWalletToken(poolVoucher) : undefined;
  const staticToken =
    WALLET_TOKEN_BY_ID[voucherAddress] ??
    Object.values(WALLET_TOKEN_BY_ID).find(
      (item) => item.contractAddress?.toLowerCase() === normalizedVoucherAddress,
    );
  const baseToken = fetchedToken ?? catalogToken ?? staticToken;
  const detailAddress = baseToken?.contractAddress ?? voucherAddress;
  const detailQuery = useMarketVoucherDetail(detailAddress);
  const currentOwner = useAssetOwner(
    detailAddress,
    detailQuery.data?.ownerAddress ?? baseToken?.owner,
  );
  const detail = detailQuery.data
    ? { ...detailQuery.data, ownerAddress: currentOwner as `0x${string}` | null }
    : undefined;
  const distanceOrigin = useDiscoveryDistanceOrigin(
    holdingsAddress?.toLowerCase() ?? GUEST_STORAGE_OWNER,
  );
  const distanceTarget =
    typeof (detail?.lat ?? baseToken?.lat) === "number" &&
    typeof (detail?.lng ?? baseToken?.lng) === "number"
      ? { lat: (detail?.lat ?? baseToken?.lat)!, lng: (detail?.lng ?? baseToken?.lng)! }
      : null;
  const distanceLabel = useMarketDistanceLabel(distanceOrigin, distanceTarget);
  const supportingDataPending =
    (!!holdingsAddress && tokensQuery.isPending) || (!!poolAddress && poolVouchersQuery.isPending);
  const resolvedAddress = detail?.address ?? baseToken?.contractAddress ?? voucherAddress;
  const resolvedVoucherValue = detail?.voucherValue ?? poolVoucher?.voucherValue ?? null;
  const resolvedVoucherUoa = detail?.voucherUoa ?? poolVoucher?.voucherUoa ?? null;
  const balance = useVoucherBalanceSummary({
    address: resolvedAddress,
    symbol: detail?.symbol ?? baseToken?.symbol ?? "TOKEN",
    decimals: baseToken?.tokenDecimals ?? detail?.decimals,
    voucherValue: resolvedVoucherValue,
    voucherUoa: resolvedVoucherUoa,
  });
  useDeskTrailLabel(detail?.name ?? baseToken?.name);
  const privateNav = canReachPrivateRoutes(auth);
  const { canEdit, holderAccess } = useCanEditVoucher(
    detail?.address ?? baseToken?.contractAddress ?? voucherAddress,
    detail,
  );

  if (!baseToken && !detail && (detailQuery.isPending || supportingDataPending)) {
    return (
      <DeskCanvas width="read">
        <p className="text-sm text-muted-foreground">{t`Loading voucher…`}</p>
      </DeskCanvas>
    );
  }
  if (!baseToken && !detail && detailQuery.isError) {
    return (
      <DeskCanvas width="read" className="space-y-3">
        <ResourceListingUnavailable kind="voucher" resourceRef={voucherAddress}>
          <p className="text-sm text-muted-foreground">{t`Couldn't load this voucher.`}</p>
          <Button
            variant="outline"
            tap
            pending={detailQuery.isFetching}
            onClick={() => void detailQuery.refetch()}
          >
            {t`Retry`}
          </Button>
        </ResourceListingUnavailable>
      </DeskCanvas>
    );
  }

  const token: WalletToken = {
    id: baseToken?.id ?? detail?.address.toLowerCase() ?? normalizedVoucherAddress,
    symbol: detail?.symbol ?? baseToken?.symbol ?? "TOKEN",
    name: detail?.name ?? baseToken?.name ?? "Token",
    amount: baseToken?.amount ?? "0",
    fiat: baseToken?.fiat ?? "",
    color: baseToken?.color ?? "var(--primary)",
    kind: "voucher",
    admin: baseToken?.admin,
    location: detail?.locationName ?? baseToken?.location,
    phone: detail?.phone ?? baseToken?.phone,
    email: detail?.email ?? baseToken?.email,
    owner: currentOwner ?? baseToken?.owner,
    contractAddress: detail?.address ?? baseToken?.contractAddress ?? voucherAddress,
    iconUrl: detail?.iconUrl ?? baseToken?.iconUrl,
    tokenDecimals: baseToken?.tokenDecimals ?? detail?.decimals ?? undefined,
    balance: baseToken?.balance,
    lastDateBlock: baseToken?.lastDateBlock,
    lat: detail?.lat ?? baseToken?.lat,
    lng: detail?.lng ?? baseToken?.lng,
  };
  const address = token.contractAddress ?? voucherAddress;
  const locationName = detail?.locationName ?? poolVoucher?.locationName ?? token.location ?? null;
  const lat = detail?.lat ?? token.lat ?? null;
  const lng = detail?.lng ?? token.lng ?? null;

  const ownerForControls = token.owner ?? null;
  const chainId = detail?.chainId ?? poolVoucher?.chainId ?? null;
  const reportVoucher: VoucherRef | undefined =
    chainId && address ? { chainId, address: address as VoucherRef["address"] } : undefined;
  const privateInfo = detailQuery.privateInfo
    ? { ...detailQuery.privateInfo, retry: () => void detailQuery.privateInfo?.refetch() }
    : undefined;
  const place = distanceLabel ?? locationName;
  const listingAvailable = !isUnlisted(detail?.listingStatus);

  return (
    <DeskDetail
      main={
        <>
          <div className="grid gap-5">
            <div className="flex min-w-0 items-center gap-4">
              <VoucherAvatar
                address={address}
                symbol={token.symbol}
                iconUrl={token.iconUrl ?? null}
                size={56}
              />
              <DeskTitleRow
                wrap
                className="flex-1"
                title={
                  <VoucherTitleLabel
                    name={token.name}
                    ticker={detail?.displaySymbol ?? detail?.legacySymbol}
                  />
                }
                meta={
                  <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                    {balance.status === "hidden" ? null : (
                      <>
                        <VoucherBalanceLine balance={balance} />
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    {listingAvailable ? (
                      <VoucherRatingLine address={address} place={place} stars={false} wrapPlace />
                    ) : null}
                    {listingAvailable ? <CreditHopsBadge kind="voucher" address={address} /> : null}
                    {detail?.tags?.length
                      ? detail.tags
                          .slice(0, 3)
                          .map((tag) => <TagBadge key={tag} tag={tag} size="sm" />)
                      : null}
                  </div>
                }
                actions={
                  listingAvailable ? (
                    <>
                      {detail?.id && detail.address ? (
                        <VoucherCatalogButton resourceId={detail.id} address={detail.address} />
                      ) : null}
                      <ResourceMessageButton context={{ kind: "voucher", resourceId: address }} />
                      <VoucherShareButton name={token.name} address={address} />
                    </>
                  ) : null
                }
              />
            </div>
            <ManagerClosureNotice
              closure={detail?.managerClosure}
              resource="voucher"
              active={detail?.active}
            />
            <ResourceListingPanel kind="voucher" resourceRef={address} />
            {!privateNav ? <MinimumTermsLink kind="voucher" /> : null}
            <VoucherActionCells
              address={address}
              name={token.name}
              ownerAddress={detail?.ownerAddress}
              hasPositiveBalance={balance.hasPositiveBalance}
              balanceStatus={balance.status}
              locationName={locationName}
              lat={lat}
              lng={lng}
              phone={detail?.phone ?? token.phone}
              website={detail?.website}
              listingAvailable={listingAvailable}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-6 [&_:focus-visible]:scroll-mt-16">
            <VoucherSectionNav
              counts={sectionCounts.counts}
              target={typeof search.tab === "string" ? search.tab : undefined}
              showHolders={!!holderAccess}
            />
            <VoucherSectionRegion id="offerings">
              <VoucherOfferingsDesk
                key={address}
                address={address}
                voucherUoa={resolvedVoucherUoa}
                ownerAddress={ownerForControls}
                canEditDetails={canEdit}
                layout="page"
                onCount={sectionCounts.report.offerings}
              />
            </VoucherSectionRegion>
            <VoucherSectionRegion id="wants">
              <VoucherWantsDesk
                key={`wants-${address}`}
                address={address}
                layout="page"
                onCount={sectionCounts.report.wants}
              />
            </VoucherSectionRegion>
            <VoucherSectionRegion id="reviews">
              <VoucherReviewsDesk
                key={`reviews-${address}`}
                address={address}
                layout="page"
                onCount={sectionCounts.report.reviews}
              />
            </VoucherSectionRegion>
            <VoucherSectionRegion id="posts">
              <VoucherPostsDesk
                voucher={reportVoucher}
                voucherName={token.name}
                voucherDataPending={detailQuery.isPending || supportingDataPending}
                canWritePost={canEdit}
                layout="page"
                onCount={sectionCounts.report.posts}
              />
            </VoucherSectionRegion>
            <VoucherSectionRegion id="activity">
              <VoucherActivityDesk
                contractAddress={address}
                layout="page"
                onCount={sectionCounts.report.activity}
              />
            </VoucherSectionRegion>
            {holderAccess ? (
              <VoucherSectionRegion id="holders">
                <SectionHeading as="h2" className="mb-3">
                  {t`Holders`}
                </SectionHeading>
                <VoucherHolders
                  address={address}
                  access={holderAccess}
                  open={search.tab === "holders"}
                  all={search.holderView === "all"}
                />
              </VoucherSectionRegion>
            ) : null}
          </div>
        </>
      }
      // Info is a members-only panel. For a visitor it is one sentence, which
      // is not worth 360px of column: the sections take the width instead, and
      // the way in is already the action strip's Sign in and the top bar's.
      side={
        !privateNav ? null : (
          <section
            aria-labelledby={infoHeadingId}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4"
          >
            <SectionHeading as="h2" id={infoHeadingId} className="sr-only">
              {t`Info`}
            </SectionHeading>
            <VoucherInfoDesk
              address={address}
              symbol={token.symbol}
              decimals={token.tokenDecimals}
              ownerAddress={ownerForControls}
              detail={detail}
              privateInfo={privateInfo}
            />
          </section>
        )
      }
    />
  );
}
