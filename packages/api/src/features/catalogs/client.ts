import {
  catalogIdSchema,
  catalogKindSchema,
  catalogMemberSchema,
  catalogSchema,
  catalogWriteSchema,
  type CatalogKind,
  type CatalogWrite,
} from "@clc/core/features/catalogs/logic";
import { listingStatusSchema } from "@clc/core/features/regions/logic";
import { z } from "zod";
import { BackendApiError, NO_HTTP_STATUS } from "../../client/errors";
import type { HttpClient } from "../../client/http-client";
import type { MarketBoundingBox } from "@clc/core/features/catalog/nearby";
import { appendMarketBounds } from "../../lib/catalog-bounds";
import { CREDIT_DISCOVERY_DEPTH, type CreditScope } from "../credit-router/client";

const catalogPageSchema = z.object({
  catalogs: z.array(catalogSchema),
  nextCursor: z.string().nullable(),
  tagFacets: z
    .array(z.object({ tag: z.string(), count: z.number().int().nonnegative() }))
    .optional(),
});
const memberPageSchema = z.object({
  items: z.array(catalogMemberSchema),
  nextCursor: z.string().nullable(),
});
const savedSchema = z.object({ catalog: catalogSchema });
const savedListingFields = {
  listingStatus: listingStatusSchema.optional(),
  submittedEditVersion: z.string().optional(),
};
const savedCatalogSchema = savedSchema.extend(savedListingFields);
const deletedSchema = z.object({ catalogId: catalogIdSchema });
const membershipSchema = z.object({ added: z.boolean() });
const savedMembershipSchema = membershipSchema.extend(savedListingFields);
export type CatalogsClient = ReturnType<typeof createCatalogsClient>;

export function createCatalogsClient(http: HttpClient) {
  async function read<S extends z.ZodType>(
    schema: S,
    path: string,
    init: RequestInit,
  ): Promise<z.output<S>> {
    const result = schema.safeParse(
      await http.request<unknown>(path, { cache: "no-store", ...init }),
    );
    if (!result.success)
      throw new BackendApiError(NO_HTTP_STATUS, "Invalid catalog response", undefined, {
        kind: "protocol",
      });
    return result.data;
  }
  function memberPath(id: string, kind: CatalogKind, resourceId: string) {
    return `/api/v2/catalogs/${catalogIdSchema.parse(id)}/${catalogKindSchema.parse(kind) === "pool" ? "pools" : "vouchers"}/${catalogIdSchema.parse(resourceId)}`;
  }
  return {
    async list(
      params: {
        cursor?: string;
        nearby?: boolean;
        bounds?: readonly MarketBoundingBox[];
        perPage?: number;
        q?: string;
        tags?: readonly string[];
        tagMatch?: "any" | "all";
        facets?: boolean;
        pools?: readonly { chainId: number; address: string }[];
        /** The server-resolved Credit filter (`creditDepth=max`); cannot be combined with `pools`. */
        credit?: CreditScope;
      },
      signal?: AbortSignal,
    ) {
      if (params.credit && params.pools?.length) {
        throw new Error("creditDepth cannot be combined with pools; send one or the other.");
      }
      const query = new URLSearchParams({ perPage: String(params.perPage ?? 20) });
      if (params.cursor) query.set("cursor", params.cursor);
      if (params.nearby) query.set("nearby", "true");
      appendMarketBounds(query, params.bounds);
      if (params.q?.trim()) query.set("q", params.q.trim());
      if (params.tags?.length) query.set("tags", params.tags.join(","));
      if (params.tagMatch === "all" && (params.tags?.length ?? 0) > 1) query.set("tagMatch", "all");
      if (params.facets) query.set("facets", "true");
      if (params.pools?.length)
        query.set("pools", params.pools.map((pool) => `${pool.chainId}:${pool.address}`).join(","));
      if (params.credit) query.set("creditDepth", CREDIT_DISCOVERY_DEPTH);
      return read(catalogPageSchema, `/api/v2/catalogs?${query}`, {
        method: "GET",
        credentials: params.nearby || params.credit ? "include" : "omit",
        signal,
      });
    },
    async mine(signal?: AbortSignal) {
      const catalogs: z.output<typeof catalogSchema>[] = [];
      let cursor: string | null = null;
      do {
        const suffix: string = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
        const page: z.output<typeof catalogPageSchema> = await read(
          catalogPageSchema,
          `/api/v2/users/me/catalogs${suffix}`,
          {
            method: "GET",
            signal,
          },
        );
        catalogs.push(...page.catalogs);
        cursor = page.nextCursor;
      } while (cursor);
      return { catalogs, nextCursor: null };
    },
    async detail(id: string, signal?: AbortSignal) {
      return (
        await read(savedSchema, `/api/v2/catalogs/${catalogIdSchema.parse(id)}`, {
          method: "GET",
          credentials: "omit",
          signal,
        })
      ).catalog;
    },
    async editRecord(id: string, signal?: AbortSignal) {
      return (
        await read(savedSchema, `/api/v2/catalogs/${catalogIdSchema.parse(id)}/edit`, {
          method: "GET",
          credentials: "include",
          signal,
        })
      ).catalog;
    },
    members(id: string, kind: CatalogKind, cursor?: string, signal?: AbortSignal) {
      const query = new URLSearchParams({ perPage: "20" });
      if (cursor) query.set("cursor", cursor);
      return read(
        memberPageSchema,
        `/api/v2/catalogs/${catalogIdSchema.parse(id)}/${catalogKindSchema.parse(kind) === "pool" ? "pools" : "vouchers"}?${query}`,
        { method: "GET", credentials: "omit", signal },
      );
    },
    async create(input: CatalogWrite, signal?: AbortSignal) {
      const { catalog, ...listing } = await read(savedCatalogSchema, "/api/v2/catalogs", {
        method: "POST",
        body: JSON.stringify(catalogWriteSchema.parse(input)),
        signal,
      });
      return { ...catalog, ...listing };
    },
    async update(id: string, input: CatalogWrite, signal?: AbortSignal) {
      const { catalog, ...listing } = await read(
        savedCatalogSchema,
        `/api/v2/catalogs/${catalogIdSchema.parse(id)}`,
        {
          method: "PUT",
          body: JSON.stringify(catalogWriteSchema.parse(input)),
          signal,
        },
      );
      return { ...catalog, ...listing };
    },
    async remove(id: string, signal?: AbortSignal) {
      return (
        await read(deletedSchema, `/api/v2/catalogs/${catalogIdSchema.parse(id)}`, {
          method: "DELETE",
          signal,
        })
      ).catalogId;
    },
    membership(id: string, kind: CatalogKind, resourceId: string, signal?: AbortSignal) {
      const query = new URLSearchParams({
        kind: catalogKindSchema.parse(kind),
        resourceId: catalogIdSchema.parse(resourceId),
      });
      return read(
        membershipSchema,
        `/api/v2/catalogs/${catalogIdSchema.parse(id)}/membership?${query}`,
        { method: "GET", signal },
      );
    },
    setMember(id: string, kind: CatalogKind, resourceId: string, added: boolean) {
      return read(savedMembershipSchema, memberPath(id, kind, resourceId), {
        method: added ? "PUT" : "DELETE",
      });
    },
  };
}
