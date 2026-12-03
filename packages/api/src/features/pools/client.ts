import { listingStatusSchema, type ListingStatus } from "@clc/core/features/regions/logic";
import type { ManagerClosure } from "@clc/core/features/account-retirement/logic";
import {
  type CatalogFilter,
  type VoucherRef,
  serializeVoucherRef,
} from "@clc/core/features/catalog/logic";
import { POOL_QUOTER_TYPES, type PoolQuoterType } from "@clc/core/features/pools/logic";
import { getAddress } from "viem";

import type { HttpClient } from "../../client/http-client";
import type { MarketBoundingBox } from "@clc/core/features/catalog/nearby";
import { appendMarketBounds } from "../../lib/catalog-bounds";
import {
  type CursorParams,
  type HexAddress,
  formatCursorQuery,
  isPresent,
  normalizeChainId,
  normalizeHex,
  normalizeID,
  normalizeNumber,
  normalizeNumericText,
  normalizeRawAmount,
  normalizeStringArray,
  normalizeManagerClosure,
  normalizeText,
  normalizeVoucherSymbol,
} from "../../lib/api-normalize";

export type { CursorParams };

export type PoolTagFacet = {
  tag: string;
  count: number;
};

export type PoolVoucherFacet = VoucherRef & {
  name: string;
  symbol: string;
  count: number;
  placeholder?: boolean;
};

export type FilteredPoolsParams = CursorParams & {
  nearby?: boolean;
  bounds?: readonly MarketBoundingBox[];
  filter: CatalogFilter;
  facets?: boolean;
  /** Only pools whose `ownerAddress` is this address. Compared case-insensitively. */
  owner?: string;
};

export type FilteredPoolPage = UserPoolPage & {
  tagFacets: PoolTagFacet[] | null;
  voucherFacets: PoolVoucherFacet[] | null;
};

export type UserPool = {
  id: string;
  /** Set while the managing account is scheduled to close, or has closed. */
  managerClosure?: ManagerClosure;
  /** False when retired in CLC; the contract and owner withdrawals remain. */
  active?: boolean;
  listingStatus?: ListingStatus;
  /** Only present on authorized private detail reads. */
  listingEditVersion?: string;
  /** Only present when a profile write stages a proposal. */
  submittedEditVersion?: string;
  chainId: number | null;
  address: HexAddress;
  name: string;
  /** Immutable SwapPool name; `name` is the effective catalog label. */
  contractName?: string | null;
  symbol: string;
  ownerAddress: HexAddress | null;
  feePpm: number | null;
  feeAddress: HexAddress | null;
  tokenRegistryAddress: HexAddress | null;
  limiterAddress: HexAddress | null;
  quoterAddress: HexAddress | null;
  /**
   * Which quoter implementation the pool was published with.
   *
   * Null for pools imported from federation and for deploys that predate
   * clc-core recording it. It cannot be recovered from `quoterAddress`: the
   * three quoters report identical ERC-165 interfaces while taking different
   * setters, so a caller configuring a token has to be told rather than infer.
   */
  quoterType: PoolQuoterType | null;
  feePolicyAddress: HexAddress | null;
  protocolFeeControllerAddress: HexAddress | null;
  feesDecoupled: boolean;
  decimals: number | null;
  description: string;
  unitOfAccount: string | null;
  locationName: string | null;
  geoLat: number | null;
  geoLng: number | null;
  email: string | null;
  website: string | null;
  phone: string | null;
  imageUrl: string | null;
  bannerUrl: string | null;
  terms: string | null;
  defaultVoucherId: string | null;
  voucherCount: number;
  tags: string[];
  createdAt?: string;
  updatedAt?: string;
};

/**
 * A pool's editable off-chain record.
 *
 * Assign-all, matching the endpoint: clc-core writes every column, so a caller
 * sends the whole record and an omitted field clears rather than preserves.
 * Nothing here mirrors SwapPool — name, symbol, decimals and the dependency
 * addresses come from the chain and cannot be edited into disagreement with it.
 */
export type PoolProfileUpdate = {
  listingPolicyVersion?: string;
  listingEditVersion?: string;
  /**
   * The catalog label, overriding the deployed SwapPool name for reads. Omit to
   * preserve the current override; send an empty string to clear it.
   */
  displayName?: string;
  description: string;
  unitOfAccount: string;
  email: string;
  website: string;
  phone: string;
  terms: string;
  locationName: string;
  geoLat: number | null;
  geoLng: number | null;
  /**
   * The two exceptions to this payload's assign-all rule: omitted preserves the
   * stored image, and `""` removes it. clc-core COALESCEs them precisely so a
   * console that predates pool images cannot blank them while fixing a typo in
   * the description.
   */
  imageUrl?: string;
  bannerUrl?: string;
  tags: string[];
  /** Explicit confirmation that these existing contacts should be removed. */
  clearContactFields?: readonly PoolContactField[];
};

export type PoolContactField = "email" | "phone" | "website";

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * The wire shape of a pool profile write, shared by the owner and admin routes.
 *
 * Blank text becomes null because clc-core writes every column it receives.
 * The display name and the two images are the exceptions: omitted preserves
 * them, and "" is the only way to clear one, so they pass through untouched and
 * only when the caller supplied them.
 */
export function serializePoolProfileUpdate(profile: PoolProfileUpdate) {
  return {
    ...(profile.listingEditVersion ? { listingEditVersion: profile.listingEditVersion } : {}),
    ...(profile.listingPolicyVersion ? { listingPolicyVersion: profile.listingPolicyVersion } : {}),
    ...(profile.displayName === undefined ? {} : { displayName: profile.displayName }),
    description: emptyToNull(profile.description),
    unitOfAccount: emptyToNull(profile.unitOfAccount),
    email: emptyToNull(profile.email),
    website: emptyToNull(profile.website),
    phone: emptyToNull(profile.phone),
    terms: emptyToNull(profile.terms),
    locationName: emptyToNull(profile.locationName),
    geoLat: profile.geoLat,
    geoLng: profile.geoLng,
    ...(profile.imageUrl === undefined ? {} : { imageUrl: profile.imageUrl }),
    ...(profile.bannerUrl === undefined ? {} : { bannerUrl: profile.bannerUrl }),
    tags: profile.tags,
    ...(profile.clearContactFields === undefined
      ? {}
      : { clearContactFields: profile.clearContactFields }),
  };
}

export type PoolVoucher = {
  id: string;
  /** Set while the managing account is scheduled to close, or has closed. */
  managerClosure?: ManagerClosure;
  chainId: number | null;
  name: string;
  description: string;
  symbol: string;
  tokenAddress: HexAddress;
  decimals: number | null;
  ownerAddress: HexAddress | null;
  voucherType: string | null;
  voucherUoa: string | null;
  voucherValue: string | null;
  locationName: string | null;
  iconUrl: string | null;
  bannerUrl: string | null;
  active: boolean;
  internal: boolean;
  isAllowed: boolean;
  /**
   * The limiter's `limitOf(token, pool)` as a raw on-chain integer, or null when
   * the catalog has not recorded one. Zero is a real value and not the same as
   * null: with a limiter configured, `SwapPool.deposit` reverts once the balance
   * would exceed the limit, so a recorded zero accepts nothing.
   */
  tokenLimit: string | null;
  /** The voucher's feed in clc-core's registry. Null when the aggregator is not a verified feed. */
  oracleFeedId: string | null;
  /** The registry name of that feed, null on the same terms. */
  oracleName: string | null;
  /**
   * The aggregator the pool's OracleQuoter maps this voucher to, EIP-55.
   * Does not imply a registered feed: an address with a null `oracleFeedId` is
   * a feed set outside the registry, which the UI shows as unverified.
   */
  oracleAddress: HexAddress | null;
  offerCount: number;
  availableOfferCount: number;
  tags: string[];
  syncedAt?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type UserPoolPage = {
  pools: UserPool[];
  first?: number;
  last?: number;
  receivedCount: number;
};

export type PoolVoucherPage = {
  /** Total allowed members, including retired vouchers, on the admin route. */
  total?: number;
  vouchers: PoolVoucher[];
  first?: number;
  last?: number;
};

type BackendPool = Partial<{
  listingStatus: unknown;
  managerClosure: unknown;
  id: string | number;
  active: boolean;
  chainId: string | number;
  address: string;
  name: string;
  contractName: string | null;
  symbol: string;
  ownerAddress: string | null;
  feePpm: string | number | null;
  feeAddress: string | null;
  description: string | null;
  imageUrl: string | null;
  image: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  tags: string[] | null;
  tokenRegistryAddress: string | null;
  limiterAddress: string | null;
  feePolicyAddress: string | null;
  protocolFeeControllerAddress: string | null;
  quoterAddress: string | null;
  quoterType: string | null;
  feesDecoupled: boolean | null;
  decimals: string | number | null;
  unitOfAccount: string | null;
  locationName: string | null;
  geoLat: string | number | null;
  geoLng: string | number | null;
  email: string | null;
  website: string | null;
  phone: string | null;
  terms: string | null;
  defaultVoucherId: string | number | null;
  voucherCount: string | number | null;
  createdAt: string;
  updatedAt: string;
}>;

type BackendPoolVoucher = Partial<{
  displaySymbol: string | null;
  managerClosure: unknown;
  id: string | number;
  chainId: string | number;
  address: string;
  name: string | null;
  description: string | null;
  symbol: string | null;
  decimals: string | number | null;
  ownerAddress: string | null;
  voucherType: string | null;
  voucherUoa: string | null;
  voucherValue: string | number | null;
  locationName: string | null;
  iconUrl: string | null;
  bannerUrl: string | null;
  active: boolean;
  internal: boolean;
  isAllowed: boolean;
  tokenLimit: string | number | null;
  oracleFeedId: string | number | null;
  oracleName: string | null;
  oracleAddress: string | null;
  offerCount: string | number | null;
  availableOfferCount: string | number | null;
  tags: string[] | null;
  syncedAt: string;
  createdAt: string;
  updatedAt: string;
}>;

type BackendFilteredPoolPage = BackendPoolPage & {
  tagFacets?: { tag?: unknown; count?: unknown }[] | null;
  voucherFacets?: BackendVoucherFacet[] | null;
};

type BackendVoucherFacet = Partial<{
  displaySymbol: string | null;
  chainId: string | number;
  address: string;
  name: string;
  symbol: string;
  count: string | number;
}>;

type BackendPoolPage = {
  pools?: BackendPool[] | null;
  first?: number;
  last?: number;
};

type BackendPoolVoucherPage = {
  total?: number;
  vouchers?: BackendPoolVoucher[] | null;
  first?: number;
  last?: number;
};

type BackendPoolEnvelope = {
  pool?: BackendPool | null;
  listingEditVersion?: unknown;
  submittedEditVersion?: unknown;
} & BackendPool;

function poolReadRequest(signal?: AbortSignal): RequestInit {
  return { method: "GET", cache: "no-store", signal };
}

export type PoolsClient = ReturnType<typeof createPoolsClient>;

export function createPoolsClient(http: HttpClient, options: { adminComposition?: boolean } = {}) {
  return {
    /**
     * Owner recovery includes retired catalog rows, unlike public discovery.
     * `owner` may name one of the account's replaced sign-in cards, to find
     * the pools its old wallet still owns on chain.
     */
    async getOwnedPools(
      params: CursorParams & { owner?: string },
      signal?: AbortSignal,
    ): Promise<UserPoolPage> {
      const owner = params.owner ? `&owner=${encodeURIComponent(params.owner)}` : "";
      const result = await http.request<BackendPoolPage>(
        `/api/v2/users/me/owned-pools${formatCursorQuery(params)}${owner}`,
        poolReadRequest(signal),
      );
      const received = result.pools ?? [];
      return {
        ...result,
        pools: received.map(normalizeUserPool).filter(isPresent),
        receivedCount: received.length,
      };
    },

    async getOwnedPoolByAddress(address: string, signal?: AbortSignal): Promise<UserPool> {
      const result = await http.request<BackendPoolEnvelope>(
        `/api/v2/users/me/owned-pools/${encodeURIComponent(address)}`,
        poolReadRequest(signal),
      );
      const pool = normalizePrivatePool(result);
      if (!pool) throw new Error("Owned pool response did not include a valid address.");
      return pool;
    },

    async getOwnedPoolVouchers(
      address: string,
      params: CursorParams,
      signal?: AbortSignal,
    ): Promise<PoolVoucherPage> {
      const result = await http.request<BackendPoolVoucherPage>(
        `/api/v2/users/me/owned-pools/${encodeURIComponent(address)}/vouchers${formatCursorQuery(params)}`,
        poolReadRequest(signal),
      );
      return {
        ...result,
        vouchers: (result.vouchers ?? []).map(normalizePoolVoucher).filter(isPresent),
      };
    },

    async getPools(
      params: CursorParams & { nearby?: boolean; bounds?: readonly MarketBoundingBox[] },
      signal?: AbortSignal,
    ): Promise<UserPoolPage> {
      const search = new URLSearchParams(formatCursorQuery(params));
      if (params.nearby) search.set("nearby", "true");
      appendMarketBounds(search, params.bounds);
      const result = await http.request<BackendPoolPage>(
        `/api/v2/pools?${search.toString()}`,
        poolReadRequest(signal),
      );
      const received = result.pools ?? [];
      return {
        ...result,
        pools: received.map(normalizePublicUserPool).filter(isPresent),
        receivedCount: received.length,
      };
    },

    async getFilteredPools(
      { filter, facets, owner, nearby, bounds, ...cursor }: FilteredPoolsParams,
      signal?: AbortSignal,
    ): Promise<FilteredPoolPage> {
      const search = new URLSearchParams(formatCursorQuery(cursor));
      if (filter.term !== "") search.set("q", filter.term);
      if (filter.tags.length > 0) search.set("tags", filter.tags.join(","));
      if (filter.tags.length > 1 && filter.tagMatch === "all") search.set("tagMatch", "all");
      if (filter.vouchers.length > 0) {
        search.set("vouchers", filter.vouchers.map(serializeVoucherRef).join(","));
      }
      if (filter.vouchers.length > 1 && filter.voucherMatch === "all") {
        search.set("voucherMatch", "all");
      }
      if (owner) search.set("owner", owner);
      if (facets) search.set("facets", "true");
      if (nearby) search.set("nearby", "true");
      appendMarketBounds(search, bounds);

      const result = await http.request<BackendFilteredPoolPage>(
        `/api/v2/pools?${search.toString()}`,
        poolReadRequest(signal),
      );

      const received = result.pools ?? [];
      return {
        ...result,
        pools: received.map(normalizePublicUserPool).filter(isPresent),
        receivedCount: received.length,
        tagFacets: result.tagFacets
          ? result.tagFacets.map(normalizePoolTagFacet).filter(isPresent)
          : null,
        voucherFacets: result.voucherFacets
          ? result.voucherFacets.map(normalizePoolVoucherFacet).filter(isPresent)
          : null,
      };
    },

    async getPoolByAddress(address: string, signal?: AbortSignal): Promise<UserPool> {
      const result = await http.request<BackendPoolEnvelope>(
        `/api/v2/pools/${encodeURIComponent(address)}`,
        poolReadRequest(signal),
      );
      const pool = normalizePublicUserPool(result.pool ?? result);
      if (!pool) throw new Error("Pool response did not include a valid address.");
      return pool;
    },

    async getPoolInfo(address: string, signal?: AbortSignal): Promise<UserPool> {
      const result = await http.request<BackendPoolEnvelope>(
        `/api/v2/pools/${encodeURIComponent(address)}/info`,
        poolReadRequest(signal),
      );
      const pool = normalizePrivatePool(result);
      if (!pool) throw new Error("Pool info response did not include a valid address.");
      return pool;
    },

    /**
     * The owner's write to their pool's catalog record. Same payload and
     * semantics as the admin route; only the authorization differs.
     */
    async updatePoolProfile(
      address: string,
      profile: PoolProfileUpdate,
      signal?: AbortSignal,
    ): Promise<UserPool> {
      const result = await http.request<BackendPoolEnvelope>(
        `/api/v2/pools/${encodeURIComponent(address)}/profile`,
        {
          method: "PUT",
          cache: "no-store",
          signal,
          body: JSON.stringify(serializePoolProfileUpdate(profile)),
        },
      );
      const pool = normalizePrivatePool(result);
      if (!pool) throw new Error("Pool update response did not include a valid address.");
      return pool;
    },

    async getPoolVouchers(
      poolAddress: string,
      params: CursorParams,
      signal?: AbortSignal,
    ): Promise<PoolVoucherPage> {
      const result = await http.request<BackendPoolVoucherPage>(
        `/api/v2/${options.adminComposition ? "admin/" : ""}pools/${encodeURIComponent(poolAddress)}/vouchers${formatCursorQuery(params)}`,
        poolReadRequest(signal),
      );
      return {
        ...result,
        vouchers: (result.vouchers ?? []).map(normalizePoolVoucher).filter(isPresent),
      };
    },
  };
}

/**
 * The backend constrains this to three values, but an unrecognised one is
 * reported as unknown rather than passed through: a caller uses it to choose
 * which contract call to sign, and a value no builder handles must not reach
 * that decision.
 *
 * All three modes support publishing and voucher management.
 */
function normalizePoolQuoterType(value: unknown): PoolQuoterType | null {
  return POOL_QUOTER_TYPES.find((candidate) => candidate === value) ?? null;
}

function normalizePoolVoucherFacet(facet: BackendVoucherFacet): PoolVoucherFacet | null {
  const chainId = normalizeChainId(facet.chainId);
  const address = normalizeHex(facet.address);
  const name = normalizeText(facet.name);
  const symbol = normalizeVoucherSymbol(facet.displaySymbol, facet.symbol, null, name ?? address);
  const count = normalizeNumber(facet.count);
  if (chainId === null || !address || !name || !symbol || count === null || count < 0) {
    return null;
  }
  return { chainId, address, name, symbol, count };
}

function normalizePoolTagFacet(facet: { tag?: unknown; count?: unknown }): PoolTagFacet | null {
  const tag = normalizeText(facet.tag);
  const count = normalizeNumber(facet.count);
  if (!tag || count === null || count < 0) return null;
  return { tag, count };
}

export function normalizePrivatePool(result: BackendPoolEnvelope): UserPool | null {
  const pool = normalizeUserPool(result.pool ?? result);
  if (!pool) return null;
  if (typeof result.listingEditVersion === "string")
    pool.listingEditVersion = result.listingEditVersion;
  if (typeof result.submittedEditVersion === "string")
    pool.submittedEditVersion = result.submittedEditVersion;
  return pool;
}

export function normalizeUserPool(pool: BackendPool): UserPool | null {
  const address = normalizeHex(pool.address);
  if (!address) return null;
  const name = normalizeText(pool.name) ?? "Community Pool";
  const symbol = normalizeText(pool.symbol) ?? "POOL";
  return {
    id: String(pool.id ?? address),
    managerClosure: normalizeManagerClosure(pool.managerClosure),
    active: pool.active !== false,
    ...(pool.listingStatus !== undefined
      ? { listingStatus: listingStatusSchema.parse(pool.listingStatus) }
      : {}),
    chainId: normalizeNumber(pool.chainId),
    address,
    name,
    contractName: normalizeText(pool.contractName),
    symbol,
    ownerAddress: normalizeHex(pool.ownerAddress),
    feePpm: normalizeNumber(pool.feePpm),
    feeAddress: normalizeHex(pool.feeAddress),
    tokenRegistryAddress: normalizeHex(pool.tokenRegistryAddress),
    limiterAddress: normalizeHex(pool.limiterAddress),
    quoterAddress: normalizeHex(pool.quoterAddress),
    quoterType: normalizePoolQuoterType(pool.quoterType),
    feePolicyAddress: normalizeHex(pool.feePolicyAddress),
    protocolFeeControllerAddress: normalizeHex(pool.protocolFeeControllerAddress),
    feesDecoupled: Boolean(pool.feesDecoupled),
    decimals: normalizeNumber(pool.decimals),
    description: normalizeText(pool.description) ?? `${name} community liquidity pool`,
    unitOfAccount: normalizeText(pool.unitOfAccount),
    locationName: normalizeText(pool.locationName),
    geoLat: normalizeNumber(pool.geoLat),
    geoLng: normalizeNumber(pool.geoLng),
    email: normalizeText(pool.email),
    website: normalizeText(pool.website),
    phone: normalizeText(pool.phone),
    imageUrl: normalizeText(pool.imageUrl ?? pool.logoUrl ?? pool.image),
    bannerUrl: normalizeText(pool.bannerUrl),
    terms: normalizeText(pool.terms),
    defaultVoucherId: normalizeID(pool.defaultVoucherId),
    voucherCount: normalizeNumber(pool.voucherCount) ?? 0,
    tags: normalizeStringArray(pool.tags),
    createdAt: pool.createdAt,
    updatedAt: pool.updatedAt,
  };
}

function normalizePublicUserPool(pool: BackendPool): UserPool | null {
  const normalized = normalizeUserPool(pool);
  return normalized ? { ...normalized, email: null, phone: null, website: null } : null;
}

function normalizePoolVoucher(voucher: BackendPoolVoucher): PoolVoucher | null {
  const tokenAddress = normalizeHex(voucher.address);
  if (!tokenAddress) return null;
  const name = normalizeText(voucher.name) ?? "Community Voucher";
  const symbol = normalizeVoucherSymbol(
    voucher.displaySymbol,
    voucher.symbol,
    "VOUCHER",
    voucher.name ?? tokenAddress,
  );
  const oracleAddress = normalizeHex(voucher.oracleAddress);
  return {
    id: String(voucher.id ?? tokenAddress),
    managerClosure: normalizeManagerClosure(voucher.managerClosure),
    chainId: normalizeNumber(voucher.chainId),
    name,
    description: normalizeText(voucher.description) ?? name,
    symbol,
    tokenAddress,
    decimals: normalizeNumber(voucher.decimals),
    ownerAddress: normalizeHex(voucher.ownerAddress),
    voucherType: normalizeText(voucher.voucherType),
    voucherUoa: normalizeText(voucher.voucherUoa),
    voucherValue: normalizeNumericText(voucher.voucherValue),
    locationName: normalizeText(voucher.locationName),
    iconUrl: normalizeText(voucher.iconUrl),
    bannerUrl: normalizeText(voucher.bannerUrl),
    active: voucher.active !== false,
    internal: Boolean(voucher.internal),
    isAllowed: voucher.isAllowed !== false,
    tokenLimit: normalizeRawAmount(voucher.tokenLimit),
    oracleFeedId: normalizeID(voucher.oracleFeedId),
    oracleName: normalizeText(voucher.oracleName),
    // The indexer stores the address as the event emitted it; the app compares EIP-55 exactly.
    oracleAddress: oracleAddress ? getAddress(oracleAddress) : null,
    offerCount: normalizeNumber(voucher.offerCount) ?? 0,
    availableOfferCount: normalizeNumber(voucher.availableOfferCount) ?? 0,
    tags: normalizeStringArray(voucher.tags),
    syncedAt: voucher.syncedAt,
    createdAt: voucher.createdAt,
    updatedAt: voucher.updatedAt,
  };
}
