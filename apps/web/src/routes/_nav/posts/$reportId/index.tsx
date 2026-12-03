import { createFileRoute, redirect, retainSearchParams } from "@tanstack/react-router";
import { lazy } from "react";
import { z } from "zod";

import { ResourceListingRoute } from "#/components/regions/resource-listing-route";
import { creditSearch } from "#/lib/navigation/credit-search";
import { LayoutSwitch } from "#/desktop/switch";
import { ReportPage } from "#/features/home/ui/report-page";

const PostDesk = lazy(() =>
  import("#/desktop/posts/post-desk").then((module) => ({ default: module.PostDesk })),
);
import { parseVoucherAddress } from "#/lib/navigation/voucher-sheet-search";

const searchSchema = z.object({
  review: z.literal(true).optional().catch(undefined),
  voucher: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/_nav/posts/$reportId/")({
  staticData: { navOwner: "posts", desktop: "fill" },
  validateSearch: (search: Record<string, unknown>) => ({
    ...searchSchema.parse(search),
    ...creditSearch(search),
  }),
  search: { middlewares: [retainSearchParams(["credit"])] },
  beforeLoad: ({ params, search }) => {
    const voucherAddress = parseVoucherAddress(search.voucher);
    if (voucherAddress) {
      throw redirect({
        to: "/vouchers/$voucherAddress",
        params: { voucherAddress },
        search: { from: "posts", reportId: params.reportId },
        replace: true,
      });
    }
    if (search.voucher !== undefined) {
      throw redirect({
        to: "/posts/$reportId",
        params: { reportId: params.reportId },
        search: {},
        replace: true,
      });
    }
  },
  component: ReportRoute,
});

function ReportRoute() {
  const { reportId } = Route.useParams();
  const { review } = Route.useSearch();
  return (
    <ResourceListingRoute kind="post" resourceRef={reportId} review={review}>
      <LayoutSwitch
        mobile={
          <div className="min-h-[100svh] bg-background pb-bottom-nav text-foreground">
            <main className="px-6 pt-[calc(env(safe-area-inset-top)+0.875rem)]">
              <ReportPage reportId={reportId} />
            </main>
          </div>
        }
        desktop={<PostDesk reportId={reportId} />}
      />
    </ResourceListingRoute>
  );
}
