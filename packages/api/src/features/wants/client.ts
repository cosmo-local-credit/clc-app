import {
  type Want,
  type WantContact,
  type WantWrite,
  wantContactFrom,
  wantContactSchema,
  wantSchema,
  wantWriteSchema,
} from "@clc/core/features/wants/logic";
import { z } from "zod";
import { listingStatusSchema } from "@clc/core/features/regions/logic";
import { BackendApiError, NO_HTTP_STATUS } from "../../client/errors";
import type { HttpClient } from "../../client/http-client";
import type { MarketBoundingBox } from "@clc/core/features/catalog/nearby";
import { normalizeVoucherSymbol } from "../../lib/api-normalize";
import { appendMarketBounds } from "../../lib/catalog-bounds";
import { CREDIT_DISCOVERY_DEPTH, type CreditScope } from "../credit-router/client";

const cursorSchema = z
  .union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)])
  .transform(Number);
const wantPageSchema = z.object({
  wants: z.array(wantSchema),
  first: cursorSchema.default(0),
  last: cursorSchema.default(0),
  tagFacets: z
    .array(z.object({ tag: z.string(), count: z.number().int().nonnegative() }))
    .optional(),
});
const wantResultSchema = z.object({ want: wantSchema });
const savedWantSchema = wantResultSchema.extend({
  listingStatus: listingStatusSchema.optional(),
  submittedEditVersion: z.string().optional(),
});
const wantContactResultSchema = z.object({ contact: wantContactSchema.nullish() });

const creatorVoucherSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    chainId: z.coerce.number().int(),
    address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
    name: z.string(),
    symbol: z.string(),
    displaySymbol: z.string().nullish(),
    decimals: z.coerce.number().int().nonnegative().nullable(),
    iconUrl: z.string().url().nullable(),
    active: z.literal(true),
  })
  .transform(({ displaySymbol, ...voucher }) => ({
    ...voucher,
    symbol: normalizeVoucherSymbol(
      displaySymbol,
      voucher.symbol,
      "VOUCHER",
      voucher.name || voucher.address,
    ),
  }));

const creatorPoolSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  chainId: z.coerce.number().int(),
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  name: z
    .string()
    .nullable()
    .transform((value) => value ?? "Community Pool"),
  symbol: z
    .string()
    .nullable()
    .transform((value) => value ?? "POOL"),
  locationName: z.string().nullable(),
  imageUrl: z.string().url().nullable(),
  voucherCount: z.coerce.number().int().nonnegative(),
  tags: z.array(z.string()),
});

const creatorVoucherPageSchema = z.object({
  vouchers: z.array(creatorVoucherSchema),
  first: cursorSchema.default(0),
  last: cursorSchema.default(0),
});

const creatorPoolPageSchema = z.object({
  pools: z.array(creatorPoolSchema),
  first: cursorSchema.default(0),
  last: cursorSchema.default(0),
});

export type WantPage = z.infer<typeof wantPageSchema>;
export type WantCreatorVoucher = z.infer<typeof creatorVoucherSchema>;
export type WantCreatorPool = z.infer<typeof creatorPoolSchema>;
export type WantCreatorVoucherPage = z.infer<typeof creatorVoucherPageSchema>;
export type WantCreatorPoolPage = z.infer<typeof creatorPoolPageSchema>;
export type WantsClient = ReturnType<typeof createWantsClient>;
export type WantsParams = {
  cursor?: number;
  next?: boolean;
  perPage?: number;
  q?: string;
  tags?: readonly string[];
  tagMatch?: "any" | "all";
  facets?: boolean;
  nearby?: boolean;
  bounds?: readonly MarketBoundingBox[];
  pools?: readonly { chainId: number; address: string }[];
  /**
   * The server-resolved Credit filter (`creditDepth=max`): resources related to the
   * pools the session wallet reaches. Needs the session, so the request carries
   * credentials and is never cached; it cannot be combined with `pools`.
   */
  credit?: CreditScope;
};

function withContact(want: Want): Want {
  return { ...want, contact: wantContactFrom(want) };
}

function withoutContact(want: Want): Want {
  const { contactPermission, contactText, email, phone, contact, ...publicWant } = want;
  void contactPermission;
  void contactText;
  void email;
  void phone;
  void contact;
  return publicWant;
}

export function createWantsClient(http: HttpClient) {
  async function read<S extends z.ZodType>(schema: S, path: string, init: RequestInit) {
    const parsed = schema.safeParse(
      await http.request<unknown>(path, { cache: "no-store", ...init }),
    );
    if (!parsed.success) {
      throw new BackendApiError(NO_HTTP_STATUS, "Invalid Want response", undefined, {
        kind: "protocol",
      });
    }
    return parsed.data;
  }

  function listPath(base: string, params: WantsParams) {
    if (params.credit && params.pools?.length) {
      throw new Error("creditDepth cannot be combined with pools; send one or the other.");
    }
    const query = new URLSearchParams({ perPage: String(params.perPage ?? 20) });
    if (params.cursor) query.set("cursor", String(params.cursor));
    if (params.cursor && params.next !== undefined) query.set("next", String(params.next));
    if (params.q?.trim()) query.set("q", params.q.trim());
    if (params.tags?.length) query.set("tags", params.tags.join(","));
    if (params.tagMatch === "all" && (params.tags?.length ?? 0) > 1) query.set("tagMatch", "all");
    if (params.facets) query.set("facets", "true");
    if (params.nearby) query.set("nearby", "true");
    appendMarketBounds(query, params.bounds);
    if (params.pools?.length)
      query.set("pools", params.pools.map((pool) => `${pool.chainId}:${pool.address}`).join(","));
    if (params.credit) query.set("creditDepth", CREDIT_DISCOVERY_DEPTH);
    return `${base}?${query}`;
  }

  return {
    async list(params: WantsParams, signal?: AbortSignal): Promise<WantPage> {
      const page = await read(wantPageSchema, listPath("/api/v2/wants", params), {
        method: "GET",
        credentials: params.nearby || params.credit ? "include" : "omit",
        signal,
      });
      return { ...page, wants: page.wants.map(withoutContact) };
    },
    async pool(poolAddress: string, params: WantsParams, signal?: AbortSignal): Promise<WantPage> {
      const page = await read(
        wantPageSchema,
        listPath(`/api/v2/pools/${encodeURIComponent(poolAddress)}/wants`, params),
        { method: "GET", credentials: "omit", signal },
      );
      return { ...page, wants: page.wants.map(withoutContact) };
    },
    async voucher(
      voucherAddress: string,
      params: WantsParams,
      signal?: AbortSignal,
    ): Promise<WantPage> {
      const page = await read(
        wantPageSchema,
        listPath(`/api/v2/vouchers/${encodeURIComponent(voucherAddress)}/wants`, params),
        { method: "GET", credentials: "omit", signal },
      );
      return { ...page, wants: page.wants.map(withoutContact) };
    },
    async mine(params: WantsParams, signal?: AbortSignal): Promise<WantPage> {
      const page = await read(wantPageSchema, listPath("/api/v2/users/me/wants", params), {
        method: "GET",
        signal,
      });
      return { ...page, wants: page.wants.map(withContact) };
    },
    async detail(id: string, signal?: AbortSignal): Promise<Want> {
      const result = await read(wantResultSchema, `/api/v2/wants/${encodeURIComponent(id)}`, {
        method: "GET",
        credentials: "omit",
        signal,
      });
      return withoutContact(result.want);
    },
    async editRecord(id: string, signal?: AbortSignal): Promise<Want> {
      const result = await read(wantResultSchema, `/api/v2/wants/${encodeURIComponent(id)}/edit`, {
        method: "GET",
        signal,
      });
      return withContact(result.want);
    },
    async contact(id: string, signal?: AbortSignal): Promise<WantContact | undefined> {
      const result = await read(
        wantContactResultSchema,
        `/api/v2/wants/${encodeURIComponent(id)}/contact`,
        { method: "GET", signal },
      );
      return result.contact ?? undefined;
    },
    async creatorVouchers(
      id: string,
      params: Pick<WantsParams, "cursor" | "next" | "perPage">,
      signal?: AbortSignal,
    ): Promise<WantCreatorVoucherPage> {
      return read(
        creatorVoucherPageSchema,
        listPath(`/api/v2/wants/${encodeURIComponent(id)}/vouchers`, params),
        { method: "GET", credentials: "omit", signal },
      );
    },
    async creatorPools(
      id: string,
      params: Pick<WantsParams, "cursor" | "next" | "perPage">,
      signal?: AbortSignal,
    ): Promise<WantCreatorPoolPage> {
      return read(
        creatorPoolPageSchema,
        listPath(`/api/v2/wants/${encodeURIComponent(id)}/pools`, params),
        { method: "GET", credentials: "omit", signal },
      );
    },
    create(input: WantWrite, signal?: AbortSignal) {
      return save("/api/v2/users/me/wants", "POST", input, signal);
    },
    update(id: string, input: WantWrite, signal?: AbortSignal) {
      return save(`/api/v2/users/me/wants/${encodeURIComponent(id)}`, "PUT", input, signal);
    },
    updateAsAdmin(id: string, input: WantWrite, signal?: AbortSignal) {
      return save(`/api/v2/wants/${encodeURIComponent(id)}`, "PUT", input, signal, false);
    },
    reopen(id: string, input: WantWrite, signal?: AbortSignal) {
      return save(`/api/v2/users/me/wants/${encodeURIComponent(id)}/reopen`, "POST", input, signal);
    },
    close(id: string, signal?: AbortSignal) {
      return http.request(`/api/v2/users/me/wants/${encodeURIComponent(id)}/close`, {
        method: "POST",
        signal,
      });
    },
    remove(id: string, signal?: AbortSignal) {
      return http.request(`/api/v2/users/me/wants/${encodeURIComponent(id)}`, {
        method: "DELETE",
        signal,
      });
    },
  };

  async function save(
    path: string,
    method: "POST" | "PUT",
    input: WantWrite,
    signal?: AbortSignal,
    includeSharePermissions = true,
  ) {
    const { shareEmail, sharePhone, ...parsed } = wantWriteSchema.parse(input);
    const { want, ...listing } = await read(savedWantSchema, path, {
      method,
      body: JSON.stringify({
        ...parsed,
        ...(includeSharePermissions ? { shareEmail, sharePhone } : {}),
        locationName: parsed.location.locationName,
        geoLat: parsed.location.lat,
        geoLng: parsed.location.lng,
        location: undefined,
      }),
      signal,
    });
    return { ...withContact(want), ...listing };
  }
}
