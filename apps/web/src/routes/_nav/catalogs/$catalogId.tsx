import { createFileRoute, retainSearchParams } from "@tanstack/react-router";
import { lazy } from "react";
import { ResourceListingRoute } from "#/components/regions/resource-listing-route";
import { creditSearch } from "#/lib/navigation/credit-search";
import { LayoutSwitch } from "#/desktop/switch";
import { CatalogDetailPage } from "#/features/catalogs/ui/catalog-detail-page";
import { useCatalogEditor } from "#/features/catalogs/hooks/use-catalog-editor";

const CatalogDesk = lazy(() =>
  import("#/desktop/catalogs/catalog-desk").then((module) => ({ default: module.CatalogDesk })),
);

export const Route = createFileRoute("/_nav/catalogs/$catalogId")({
  staticData: { navOwner: "wallet", desktop: "fill" },
  // `?edit` opens the editor in either layout, so Back closes it.
  validateSearch: (
    search: Record<string, unknown>,
  ): { edit?: true; review?: true; credit?: 1 } => ({
    ...(search.edit === true || search.edit === "true" ? { edit: true as const } : {}),
    ...(search.review === true || search.review === "true" ? { review: true as const } : {}),
    ...creditSearch(search),
  }),
  search: { middlewares: [retainSearchParams(["credit"])] },
  component: CatalogDetailRoute,
});
function CatalogDetailRoute() {
  const id = Route.useParams().catalogId;
  const { review } = Route.useSearch();
  const editor = useCatalogEditor();
  return (
    <ResourceListingRoute kind="catalog" resourceRef={id} review={review}>
      <LayoutSwitch
        mobile={<CatalogDetailPage id={id} editor={editor} />}
        desktop={<CatalogDesk id={id} editor={editor} />}
      />
    </ResourceListingRoute>
  );
}
