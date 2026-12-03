import type { ListingReview, Region } from "@clc/core/features/regions/logic";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vite-plus/test";
import { createHttpClient } from "../../client/http-client";
import { createRegionsClient } from "./client";
import {
  adminRegionsQueryOptions,
  myRegionsQueryOptions,
  listingReviewsQueryOptions,
  poolListingReviewQueryOptions,
  poolListingPreviewQueryOptions,
  regionCountriesQueryOptions,
  regionCountryQueryOptions,
} from "./queries";

const staff = "0x1111111111111111111111111111111111111111";
const region: Region = {
  id: "reg-1",
  name: "Bhutan",
  countryCode: "BTN",
  active: true,
  revision: 2,
  boundary: {
    type: "Polygon",
    coordinates: [
      [
        [89, 27],
        [90, 27],
        [89, 28],
        [89, 27],
      ],
    ],
  },
  poolApproval: false,
  assignedAdmins: [],
};

function setup(result: unknown) {
  const fetch = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
    Promise.resolve(new Response(JSON.stringify({ ok: true, result }))),
  );
  return {
    fetch,
    client: createRegionsClient(createHttpClient({ baseUrl: "https://api.test", fetch })),
  };
}

describe("region transport", () => {
  it("reads only the signed-in viewer's scope with cancellation and no shared cache", async () => {
    const { fetch, client } = setup({ regions: [region] });
    const query = new QueryClient();
    const scope = myRegionsQueryOptions(client, staff);
    expect(scope.refetchOnWindowFocus).toBe("always");
    expect(await query.fetchQuery(scope)).toEqual([region]);
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      "https://api.test/api/v2/regions/me",
      expect.objectContaining({
        credentials: "include",
        cache: "no-store",
        signal: expect.any(AbortSignal),
      }),
    );
    expect(myRegionsQueryOptions(client, "").enabled).toBe(false);
    expect(myRegionsQueryOptions(client, "0xother").queryKey).not.toEqual(scope.queryKey);
    query.clear();
  });

  it("sends a preset reference or custom geometry and preserves the write revision", async () => {
    const { fetch, client } = setup({ region });
    const { name, boundary, countryCode, active, poolApproval, revision } = region;
    await client.create({ name, boundary, countryCode, active, poolApproval });
    await client.update(region.id, {
      name,
      boundary,
      countryCode: null,
      active,
      poolApproval,
      revision,
    });
    expect(JSON.parse(fetch.mock.calls[0]?.[1]?.body as string)).toEqual({
      name,
      countryCode,
      active,
      poolApproval,
    });
    expect(JSON.parse(fetch.mock.calls[1]?.[1]?.body as string)).toMatchObject({
      boundary,
      revision,
      countryCode: null,
    });
  });

  it("carries explicit conversion confirmation and rejects malformed server regions", async () => {
    const { fetch, client } = setup({ region });
    await client.setAssignment(region.id, staff, true, true);
    expect(fetch.mock.calls[0]?.[0]).toBe(
      `https://api.test/api/v2/admin/regions/${region.id}/assignments/${staff}`,
    );
    expect(JSON.parse(fetch.mock.calls[0]?.[1]?.body as string)).toEqual({
      assigned: true,
      confirmGlobalConversion: true,
    });
    const malformed = setup({ regions: [{ ...region, boundary: null }] });
    await expect(malformed.client.list()).rejects.toMatchObject({ kind: "protocol" });
  });

  it("keeps admin lists, country options, and selected boundaries separate by viewer", async () => {
    const bhutan = { code: "BTN", name: "Bhutan" };
    const fetch = vi.fn((input: RequestInfo | URL) => {
      const path = new URL(input as string).pathname;
      const result = path.endsWith("/countries/BTN")
        ? { country: { ...bhutan, boundary: region.boundary } }
        : path.endsWith("/countries")
          ? { countries: [bhutan] }
          : { regions: [region] };
      return Promise.resolve(new Response(JSON.stringify({ ok: true, result })));
    });
    const client = createRegionsClient(createHttpClient({ baseUrl: "https://api.test", fetch }));
    const query = new QueryClient();
    const otherStaff = "0x2222222222222222222222222222222222222222";
    try {
      await expect(query.fetchQuery(adminRegionsQueryOptions(client, staff))).resolves.toEqual([
        region,
      ]);
      await expect(query.fetchQuery(regionCountriesQueryOptions(client, staff))).resolves.toEqual([
        bhutan,
      ]);
      expect(regionCountryQueryOptions(client, staff, "").enabled).toBe(false);
      const selected = regionCountryQueryOptions(client, staff, "BTN");
      await expect(query.fetchQuery(selected)).resolves.toEqual({
        ...bhutan,
        boundary: region.boundary,
      });
      expect(fetch.mock.calls.map(([url]) => new URL(url as string).pathname)).toEqual([
        "/api/v2/admin/regions",
        "/api/v2/admin/regions/countries",
        "/api/v2/admin/regions/countries/BTN",
      ]);
      expect(
        query.getQueryData(regionCountryQueryOptions(client, otherStaff, "BTN").queryKey),
      ).toBeUndefined();
      expect(query.getQueryData(myRegionsQueryOptions(client, staff).queryKey)).toBeUndefined();
    } finally {
      query.clear();
    }
  });
  it("manages the private trust list with canonical address and the grant ID", async () => {
    const trusted = {
      ...region,
      trustedAccounts: [{ id: "9", kind: "safe", address: staff, username: null }],
    };
    const { client, fetch } = setup({ region: trusted });
    await expect(client.grantTrust(region.id, "safe", staff)).resolves.toEqual(trusted);
    await client.revokeTrust(region.id, "9");
    expect(fetch).toHaveBeenNthCalledWith(
      1,
      `https://api.test/api/v2/admin/regions/${region.id}/trusted-accounts`,
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ kind: "safe", address: staff }),
      }),
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      `https://api.test/api/v2/admin/regions/${region.id}/trusted-accounts/9`,
      expect.objectContaining({
        method: "DELETE",
        cache: "no-store",
      }),
    );
  });
});

describe("listing review transport", () => {
  const pool = "0x2222222222222222222222222222222222222222";
  const review: ListingReview = {
    id: "41",
    kind: "pool",
    chainId: 100,
    address: pool,
    name: "Thimphu Pool",
    regionName: "Bhutan",
    status: "pending",
    submittedAt: "2026-12-01T00:00:00Z",
    decidedAt: null,
    denialReason: null,
    username: null,
    profileAddress: null,
  };

  it("isolates reviewer data and pagination from the creator's outcomes and other viewers", async () => {
    const { fetch, client } = setup({ reviews: [review], next: "41" });
    const cache = new QueryClient();
    const queue = listingReviewsQueryOptions(client, staff, "queue");
    await cache.fetchInfiniteQuery(queue);
    await client.listingReviews("queue", "41");
    expect(fetch.mock.calls[1]?.[0]).toBe(
      "https://api.test/api/v2/listing-reviews?view=queue&before=41",
    );
    expect(
      cache.getQueryData(listingReviewsQueryOptions(client, staff, "outcomes").queryKey),
    ).toBeUndefined();
    expect(
      cache.getQueryData(listingReviewsQueryOptions(client, pool, "queue").queryKey),
    ).toBeUndefined();
    expect(queue.getNextPageParam({ reviews: [review], next: "41" }, [], undefined, [])).toBe("41");
    cache.clear();
  });

  it("reads protected detail with cancellation and submits only the chosen review and policy versions", async () => {
    const record = {
      pool: { description: null, locationName: "Thimphu", terms: null },
      review,
      canDecide: true,
      canResubmit: false,
      selfReview: false,
      preview: null,
    };
    const { fetch, client } = setup(record);
    const cache = new QueryClient();
    await expect(
      cache.fetchQuery(poolListingReviewQueryOptions(client, staff, pool)),
    ).resolves.toEqual(record);
    const path = `https://api.test/api/v2/pools/${pool}/listing-review`;
    expect(fetch).toHaveBeenCalledWith(
      path,
      expect.objectContaining({
        credentials: "include",
        cache: "no-store",
        signal: expect.any(AbortSignal),
      }),
    );
    const action = setup({ address: pool });
    const input = { version: "41", status: "denied", reason: "Clarify the terms" } as const;
    await action.client.decidePoolListing(pool, input);
    await action.client.resubmitPoolListing(pool, "41", "preview-3");
    await action.client.discardPoolListingEdit(pool, "41");
    expect(
      action.fetch.mock.calls.map(([url, init]) => [
        url,
        init?.cache,
        JSON.parse(init?.body as string),
      ]),
    ).toEqual([
      [`${path}/decision`, "no-store", input],
      [`${path}/resubmit`, "no-store", { version: "41", policyVersion: "preview-3" }],
      [`${path}/discard`, "no-store", { version: "41" }],
    ]);
    cache.clear();
  });
  it("separates create and edit previews at exactly the same coordinates", async () => {
    const preview = { policy: "requiresApproval", policyVersion: "policy", editVersion: "41" };
    const { fetch, client } = setup({ preview });
    const query = new QueryClient();
    const editing = poolListingPreviewQueryOptions(client, staff, null, null, {
      poolAddress: pool,
    });
    const creating = poolListingPreviewQueryOptions(client, staff, null, null);
    await expect(query.fetchQuery(editing)).resolves.toEqual(preview);
    expect(query.getQueryData(creating.queryKey)).toBeUndefined();
    expect(fetch).toHaveBeenCalledWith(
      "https://api.test/api/v2/regions/listing-preview",
      expect.objectContaining({
        body: JSON.stringify({ geoLat: null, geoLng: null, poolAddress: pool }),
        signal: expect.any(AbortSignal),
        cache: "no-store",
      }),
    );
    query.clear();
  });
});
