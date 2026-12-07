import { createFileRoute, retainSearchParams } from "@tanstack/react-router";
import { lazy } from "react";
import { z } from "zod";

import { ResourceListingRoute } from "#/components/regions/resource-listing-route";
import { LayoutSwitch } from "#/desktop/switch";
import { VoucherDetailPage } from "#/features/wallet/ui";
import { creditSearch } from "#/lib/navigation/credit-search";
import { parseVoucherAddress } from "#/lib/navigation/voucher-sheet-search";

const VoucherDesk = lazy(() =>
  import("#/desktop/vouchers/voucher-desk").then((module) => ({ default: module.VoucherDesk })),
);

const searchSchema = z.object({
  review: z.literal(true).optional().catch(undefined),
  tab: z
    .enum(["offerings", "wants", "activity", "info", "reviews", "posts", "holders"])
    .optional()
    .catch(undefined),
  holderView: z.literal("all").optional().catch(undefined),
  /** Screen the voucher was opened from; names the Back chevron. */
  from: z.enum(["market", "posts", "wallet", "vouchers", "wants"]).optional().catch(undefined),
  poolAddress: z.string().optional().catch(undefined),
  reportId: z.string().trim().min(1).optional().catch(undefined),
  wantId: z.string().trim().min(1).optional().catch(undefined),
});

export const Route = createFileRoute("/_nav/vouchers/$voucherAddress")({
  staticData: { navOwner: "voucher", desktop: "fill" },
  validateSearch: (search: Record<string, unknown>) => ({
    ...searchSchema.parse(search),
    ...creditSearch(search),
  }),
  search: { middlewares: [retainSearchParams(["credit"])] },
  component: VoucherDetailRoute,
});

function VoucherDetailRoute() {
  const { voucherAddress } = Route.useParams();
  const { from, poolAddress, reportId, tab, holderView, wantId, review } = Route.useSearch();
  const address = parseVoucherAddress(voucherAddress);
  const mobile = (
    <VoucherDetailPage
      voucherAddress={voucherAddress}
      activeTab={tab}
      allHolders={holderView === "all"}
      origin={from ?? "market"}
      poolAddress={poolAddress}
      reportId={reportId}
      wantId={wantId}
    />
  );
  return (
    <ResourceListingRoute kind="voucher" resourceRef={address ?? ""} review={review}>
      <LayoutSwitch
        mobile={mobile}
        desktop={address ? <VoucherDesk voucherAddress={address} /> : mobile}
      />
    </ResourceListingRoute>
  );
}
