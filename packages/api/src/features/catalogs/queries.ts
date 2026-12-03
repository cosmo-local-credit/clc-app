import { resourceLimitKeys } from "../resource-limits/queries";
import { marketMapKeys } from "../market-map/queries";
import { marketplaceKeys } from "../marketplace/queries";
import type { CatalogKind, CatalogWrite } from "@clc/core/features/catalogs/logic";
import { infiniteQueryOptions, mutationOptions, queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { CatalogsClient } from "./client";
import type { CreditScope } from "../credit-router/client";
import { creditScopeKey } from "../credit-router/queries";
import { transientBackendReadQueryPolicy } from "../../client/errors";
import { listingReviewKeys } from "../regions/queries";

export const catalogKeys = {
  all: ["clc", "catalogs"] as const,
  list: (
    input:
      | {
          scope?: string;
          nearby?: boolean;
          bounds?: readonly import("@clc/core/features/catalog/nearby").MarketBoundingBox[];
          q?: string;
          tags?: readonly string[];
          tagMatch?: "any" | "all";
          pools?: readonly { chainId: number; address: string }[];
          credit?: CreditScope;
        }
      | string = {},
  ) => {
    const params = typeof input === "string" ? { scope: input, nearby: false } : input;
    return [
      "clc",
      "catalogs",
      "list",
      params.scope ?? "public",
      params.nearby === true,
      params.bounds,
      params.q?.trim() ?? "",
      [...(params.tags ?? [])],
      params.tagMatch ?? "any",
      params.pools?.map((pool) => `${pool.chainId}:${pool.address.toLowerCase()}`),
      ...("credit" in params && params.credit ? [creditScopeKey(params.credit)] : []),
    ] as const;
  },
  mine: (address: string) => ["clc", "catalogs", "mine", address.toLowerCase()] as const,
  detail: (id: string) => ["clc", "catalogs", "detail", id] as const,
  edit: (id: string, viewer: string) =>
    ["clc", "catalogs", "edit", id, viewer.toLowerCase()] as const,
  members: (id: string, kind: CatalogKind) => ["clc", "catalogs", "members", id, kind] as const,
  completeMembers: (id: string, kind: CatalogKind) =>
    ["clc", "catalogs", "members", "complete", id, kind] as const,
  membership: (address: string, id: string, kind: CatalogKind, resourceId: string) =>
    ["clc", "catalogs", "membership", address.toLowerCase(), id, kind, resourceId] as const,
};

export function catalogsInfiniteQueryOptions(
  client: CatalogsClient,
  input:
    | {
        scope?: string;
        nearby?: boolean;
        bounds?: readonly import("@clc/core/features/catalog/nearby").MarketBoundingBox[];
        q?: string;
        tags?: readonly string[];
        tagMatch?: "any" | "all";
        pools?: readonly { chainId: number; address: string }[];
        credit?: CreditScope;
      }
    | string = {},
) {
  const params = typeof input === "string" ? { scope: input, nearby: false } : input;
  return infiniteQueryOptions({
    queryKey: catalogKeys.list(params),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      client.list(
        {
          cursor: pageParam,
          nearby: params.nearby === true,
          bounds: params.bounds,
          q: params.q,
          tags: params.tags,
          tagMatch: params.tagMatch,
          pools: params.pools,
          ...("credit" in params && params.credit ? { credit: params.credit } : {}),
          facets: true,
        },
        signal,
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}
export function myCatalogsQueryOptions(client: CatalogsClient, address: string) {
  return queryOptions({
    queryKey: catalogKeys.mine(address),
    queryFn: ({ signal }) => client.mine(signal),
    enabled: !!address,
    ...transientBackendReadQueryPolicy,
  });
}
export function catalogDetailQueryOptions(client: CatalogsClient, id: string) {
  return queryOptions({
    queryKey: catalogKeys.detail(id),
    queryFn: ({ signal }) => client.detail(id, signal),
  });
}
export function catalogEditQueryOptions(
  client: CatalogsClient,
  id: string,
  viewer: string | undefined,
) {
  return queryOptions({
    queryKey: catalogKeys.edit(id, viewer ?? "none"),
    queryFn: ({ signal }) => client.editRecord(id, signal),
    enabled: Boolean(id && viewer),
    gcTime: 0,
    refetchOnWindowFocus: "always",
    retry: false,
  });
}
export function catalogMembersQueryOptions(client: CatalogsClient, id: string, kind: CatalogKind) {
  return infiniteQueryOptions({
    queryKey: catalogKeys.members(id, kind),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => client.members(id, kind, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/**
 * Every current member of one kind, used by an add picker before it offers a
 * candidate. This deliberately has a different key and result shape from the
 * visible infinite list: verifying later pages must not silently expand the
 * Catalog detail section behind the open sheet.
 */
export function catalogCompleteMembersQueryOptions(
  client: CatalogsClient,
  id: string,
  kind: CatalogKind,
) {
  return queryOptions({
    queryKey: catalogKeys.completeMembers(id, kind),
    queryFn: async ({ signal }) => {
      const items: Awaited<ReturnType<CatalogsClient["members"]>>["items"] = [];
      const cursors = new Set<string>();
      let cursor: string | undefined;

      do {
        const page = await client.members(id, kind, cursor, signal);
        items.push(...page.items);
        cursor = page.nextCursor ?? undefined;
        if (cursor && cursors.has(cursor)) {
          throw new Error("Catalog membership pagination repeated a cursor.");
        }
        if (cursor) cursors.add(cursor);
      } while (cursor);

      return items;
    },
  });
}
export function catalogMembershipQueryOptions(
  client: CatalogsClient,
  address: string,
  id: string,
  kind: CatalogKind,
  resourceId: string,
) {
  return queryOptions({
    queryKey: catalogKeys.membership(address, id, kind, resourceId),
    queryFn: ({ signal }) => client.membership(id, kind, resourceId, signal),
    enabled: !!address && !!id,
  });
}

/**
 * Mutation keys, exported so a view that mounts while a write is still in
 * flight (the phone/desktop swap) can see it. A new catalog is `"new"`.
 */
export const catalogMutationKeys = {
  save: (id?: string) => [...catalogKeys.all, "save", id ?? "new"] as const,
  remove: (id: string) => [...catalogKeys.all, "remove", id] as const,
  member: (address: string) => [...catalogKeys.all, "member", address.toLowerCase()] as const,
};

/** Keep detail seeded while refreshing every list/count/member affected by a write. */
export function saveCatalogMutationOptions(
  client: CatalogsClient,
  queryClient: QueryClient,
  id?: string,
) {
  return mutationOptions({
    mutationKey: catalogMutationKeys.save(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: resourceLimitKeys.all }),
    mutationFn: (input: CatalogWrite) => (id ? client.update(id, input) : client.create(input)),
    onSuccess: async ({ listingStatus, submittedEditVersion, ...catalog }) => {
      if (listingStatus !== "pending" && listingStatus !== "denied" && !submittedEditVersion) {
        queryClient.setQueryData(catalogKeys.detail(catalog.id), catalog);
      }
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: catalogKeys.all,
          predicate: (query) => query.queryKey[2] !== "detail",
        }),
        queryClient.invalidateQueries({ queryKey: listingReviewKeys.all }),
      ]);
    },
  });
}

/** Refresh every public and owner-scoped projection affected by permanent deletion. */
export function deleteCatalogMutationOptions(
  client: CatalogsClient,
  queryClient: QueryClient,
  id: string,
) {
  return mutationOptions({
    mutationKey: catalogMutationKeys.remove(id),
    mutationFn: () => client.remove(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: catalogKeys.all,
          predicate: (query) => query.queryKey[2] !== "detail",
        }),
        queryClient.invalidateQueries({ queryKey: marketplaceKeys.all }),
        queryClient.invalidateQueries({ queryKey: marketMapKeys.all }),
        queryClient.invalidateQueries({ queryKey: resourceLimitKeys.all }),
      ]);
    },
  });
}
export function catalogMemberMutationOptions(
  client: CatalogsClient,
  queryClient: QueryClient,
  address: string,
) {
  return mutationOptions({
    mutationKey: catalogMutationKeys.member(address),
    mutationFn: (input: {
      catalogId: string;
      kind: CatalogKind;
      resourceId: string;
      added: boolean;
    }) => client.setMember(input.catalogId, input.kind, input.resourceId, input.added),
    onSuccess: async (state, input) => {
      if (!state.submittedEditVersion) {
        queryClient.setQueryData(
          catalogKeys.membership(address, input.catalogId, input.kind, input.resourceId),
          { added: state.added },
        );
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: catalogKeys.all }),
        queryClient.invalidateQueries({ queryKey: listingReviewKeys.all }),
      ]);
    },
  });
}
