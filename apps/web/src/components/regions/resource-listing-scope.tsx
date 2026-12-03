import { resourceListingQueryOptions } from "@clc/api/features/regions/queries";
import type { ListingKind, ResourceListingDetail } from "@clc/core/features/regions/logic";
import { isAdminRole, isRegionalAdminRole } from "@clc/core/features/users/roles";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, type ReactNode } from "react";

import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { regionsClient } from "#/lib/api/regions";

export type ListingResource = { kind: ListingKind; resourceRef: string };

type ListingScopeValue = ListingResource & {
  data: ResourceListingDetail | undefined;
  query: { isPending: boolean; isFetching: boolean; refetch: () => void };
};

const ScopeContext = createContext<ListingScopeValue | undefined>(undefined);

/** Opening a public detail only checks staff capabilities for a staff session. */
export function StaffListingScope({
  kind,
  resourceRef,
  children,
}: ListingResource & {
  children: ReactNode;
}) {
  const auth = useAuthStatus();
  const viewer = auth.isAuthenticated ? auth.session?.address : undefined;
  return viewer &&
    resourceRef &&
    (isAdminRole(auth.session?.role) || isRegionalAdminRole(auth.session?.role)) ? (
    <ListingScope key={viewer} kind={kind} resourceRef={resourceRef} viewer={viewer}>
      {children}
    </ListingScope>
  ) : (
    children
  );
}

export function ListingScope({
  kind,
  resourceRef,
  children,
  viewer,
}: ListingResource & {
  children: ReactNode;
  viewer: string;
}) {
  const query = useQuery(resourceListingQueryOptions(regionsClient, viewer, kind, resourceRef));
  return (
    <ScopeContext.Provider
      value={{
        kind,
        resourceRef,
        query,
        // Failed scope revalidation must not leave any private data mounted.
        data: query.isSuccess ? query.data : undefined,
      }}
    >
      {children}
    </ScopeContext.Provider>
  );
}

export function useListingScope(kind: ListingKind, resourceRef: string) {
  const scope = useContext(ScopeContext);
  if (scope?.kind !== kind || scope.resourceRef.toLowerCase() !== resourceRef.toLowerCase()) return;
  return scope;
}
