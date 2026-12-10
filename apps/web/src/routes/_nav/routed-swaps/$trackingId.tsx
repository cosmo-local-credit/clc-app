import { createFileRoute, retainSearchParams } from "@tanstack/react-router";
import { lazy } from "react";

import { AuthenticatedRoute } from "#/components/auth/authenticated-route";
import { LayoutSwitch } from "#/desktop/switch";
import { useRoutedSwapReceipt } from "#/features/credit/hooks/use-routed-swap-receipt";
import { RoutedSwapReceiptPage } from "#/features/credit/ui";
import { creditSearch } from "#/lib/navigation/credit-search";

const RoutedSwapReceiptDesk = lazy(() =>
  import("#/desktop/credit/routed-swap-receipt-desk").then((module) => ({
    default: module.RoutedSwapReceiptDesk,
  })),
);

export const Route = createFileRoute("/_nav/routed-swaps/$trackingId")({
  staticData: { navOwner: "wallet", desktop: "fill" },
  validateSearch: creditSearch,
  search: { middlewares: [retainSearchParams(["credit"])] },
  component: RoutedSwapReceiptRoute,
});

function RoutedSwapReceiptRoute() {
  const { trackingId } = Route.useParams();
  const { credit } = Route.useSearch();
  return (
    <AuthenticatedRoute>
      <ReceiptScreen trackingId={trackingId} credit={credit} />
    </AuthenticatedRoute>
  );
}

function ReceiptScreen({ trackingId, credit }: { trackingId: string; credit?: 1 }) {
  const receipt = useRoutedSwapReceipt(trackingId, credit);
  return (
    <LayoutSwitch
      mobile={<RoutedSwapReceiptPage receipt={receipt} />}
      desktop={<RoutedSwapReceiptDesk receipt={receipt} />}
    />
  );
}
