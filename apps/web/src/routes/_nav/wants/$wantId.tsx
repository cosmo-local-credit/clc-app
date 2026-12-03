import { createFileRoute, retainSearchParams } from "@tanstack/react-router";
import { lazy } from "react";
import { z } from "zod";
import { ResourceListingRoute } from "#/components/regions/resource-listing-route";
import { creditSearch } from "#/lib/navigation/credit-search";
import { LayoutSwitch } from "#/desktop/switch";
import { WantDetailPage } from "#/features/wants/ui/want-detail-page";

const WantDetailDesk = lazy(() =>
  import("#/desktop/wants/want-detail-desk").then((module) => ({
    default: module.WantDetailDesk,
  })),
);

const searchSchema = z.object({
  review: z.literal(true).optional().catch(undefined),
  from: z.enum(["market", "wallet"]).optional().catch(undefined),
  poolAddress: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/_nav/wants/$wantId")({
  staticData: { navOwner: "market", desktop: "fill" },
  validateSearch: (search: Record<string, unknown>) => ({
    ...searchSchema.parse(search),
    ...creditSearch(search),
  }),
  search: { middlewares: [retainSearchParams(["credit"])] },
  component: WantRoute,
});

function WantRoute() {
  const search = Route.useSearch();
  const { wantId } = Route.useParams();
  const page = <WantDetailPage id={wantId} from={search.from} poolAddress={search.poolAddress} />;
  return (
    <ResourceListingRoute kind="want" resourceRef={wantId} review={search.review}>
      <LayoutSwitch mobile={page} desktop={<WantDetailDesk wantId={wantId} />} />
    </ResourceListingRoute>
  );
}
