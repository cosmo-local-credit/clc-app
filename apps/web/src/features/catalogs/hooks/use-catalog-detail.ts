import { BackendApiError } from "@clc/api/client/errors";
import { catalogDetailQueryOptions } from "@clc/api/features/catalogs/queries";
import { isAdminRole } from "@clc/core/features/users/roles";
import { useQuery } from "@tanstack/react-query";

import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { catalogsClient } from "#/lib/api/catalogs";

/** A catalog and whether the signed-in account owns it. */
export function useCatalogDetail(id: string) {
  const auth = useAuthStatus();
  const query = useQuery({ ...catalogDetailQueryOptions(catalogsClient, id), retry: false });
  const notFound = query.error instanceof BackendApiError && query.error.status === 404;
  // Keep public content through a failed refresh, unless the Catalog is gone.
  const catalog = notFound ? undefined : query.data;
  const viewerAddress = auth.isAuthenticated ? auth.session?.address : undefined;
  const owner = Boolean(
    viewerAddress && catalog?.ownerAddress.toLowerCase() === viewerAddress.toLowerCase(),
  );
  return {
    query,
    catalog,
    notFound,
    owner,
    canEdit: owner || (!!viewerAddress && isAdminRole(auth.session?.role)),
  };
}
