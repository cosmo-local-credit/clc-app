import { BackendApiError } from "@clc/api/client/errors";
import {
  catalogDetailQueryOptions,
  catalogEditQueryOptions,
} from "@clc/api/features/catalogs/queries";
import { isAdminRole } from "@clc/core/features/users/roles";
import { useQuery } from "@tanstack/react-query";

import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { useListingScope } from "#/components/regions/resource-listing-scope";
import { catalogsClient } from "#/lib/api/catalogs";

/** A catalog and whether the signed-in account owns it. */
export function useCatalogDetail(id: string, editing = false) {
  const auth = useAuthStatus();
  const listing = useListingScope("catalog", id);
  const query = useQuery({ ...catalogDetailQueryOptions(catalogsClient, id), retry: false });
  const notFound = query.error instanceof BackendApiError && query.error.status === 404;
  // Keep public content through a failed refresh, unless the Catalog is gone.
  const catalog = notFound ? undefined : query.data;
  const viewerAddress = auth.isAuthenticated ? auth.session?.address : undefined;
  const owner = Boolean(
    viewerAddress && catalog?.ownerAddress.toLowerCase() === viewerAddress.toLowerCase(),
  );
  const canEdit =
    owner ||
    (!!viewerAddress && isAdminRole(auth.session?.role)) ||
    listing?.data?.canEdit === true;
  // A hidden listing must hydrate its editor privately, never via the public
  // detail cache. Visible listings retain the normal lightweight editor seed.
  const editQuery = useQuery(
    catalogEditQueryOptions(
      catalogsClient,
      id,
      editing && !catalog && notFound ? viewerAddress : undefined,
    ),
  );
  return {
    query,
    catalog,
    notFound,
    owner,
    canEdit,
    editQuery,
    editCatalog: catalog ?? (editQuery.isSuccess ? editQuery.data : undefined),
  };
}
