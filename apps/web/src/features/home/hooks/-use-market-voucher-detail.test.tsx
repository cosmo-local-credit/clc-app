import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { MarketVoucherDetail } from "@clc/api/features/market/client";
import { voucherKeys } from "@clc/api/features/market/queries";
import {
  marketVoucherDetailQuery,
  useCurrentMarketVoucherDetail,
  useMarketVoucherDetail,
} from "./use-market-voucher-detail";

const getMarketVoucher = vi.hoisted(() => vi.fn());
const getVoucherInfo = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({
  isAuthenticated: false,
  session: undefined as { address: string; role?: string } | undefined,
}));

vi.mock("@clc/api/features/market/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@clc/api/features/market/client")>();
  return { ...actual, getMarketVoucher, getVoucherInfo };
});

vi.mock("#/features/auth/hooks/use-auth-status", () => ({ useAuthStatus: () => auth }));

// The app-owned client is the seam the code now goes through. Build it from
// the already-mocked resource modules above so their overrides still apply.
vi.mock("#/lib/api/market", async () => ({
  marketClient: await import("@clc/api/features/market/client"),
}));

const CHECKSUMMED = "0xAbC0000000000000000000000000000000000123";

function detail(overrides: Partial<MarketVoucherDetail> = {}): MarketVoucherDetail {
  return {
    id: "2710",
    chainId: 42220,
    address: CHECKSUMMED,
    name: "Priscilah Malii",
    symbol: "MALII",
    decimals: 6,
    ownerAddress: null,
    description: null,
    voucherUoa: "KSH",
    voucherValue: "10",
    locationName: "C96, KEN",
    lat: -1.450979,
    lng: 38.235115,
    email: "issuer@example.org",
    website: null,
    phone: null,
    terms: null,
    iconUrl: null,
    bannerUrl: null,
    tags: [],
    kind: "goods",
    markerIcon: null,
    markerColor: null,
    active: true,
    ...overrides,
  };
}

function newClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 60_000, refetchOnWindowFocus: false, retry: false },
    },
  });
}

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

beforeEach(() => {
  getMarketVoucher.mockReset();
  getVoucherInfo.mockReset();
  auth.isAuthenticated = false;
  auth.session = undefined;
});

afterEach(() => {
  focusManager.setFocused(undefined);
  vi.restoreAllMocks();
});

describe("useMarketVoucherDetail", () => {
  it("resolves the voucher for an address", async () => {
    getMarketVoucher.mockResolvedValue(detail());
    const client = newClient();

    const { result } = renderHook(() => useMarketVoucherDetail(CHECKSUMMED), {
      wrapper: wrapper(client),
    });

    await waitFor(() => expect(result.current.data?.symbol).toBe("MALII"));
    expect(getMarketVoucher).toHaveBeenCalledWith(CHECKSUMMED, expect.anything());
  });

  it("merges wallet-scoped authenticated information without writing it to the public cache", async () => {
    auth.isAuthenticated = true;
    auth.session = { address: "0x1111111111111111111111111111111111111111" };
    getMarketVoucher.mockResolvedValue(detail({ email: null, website: null, phone: null }));
    getVoucherInfo.mockResolvedValue(
      detail({ email: "issuer@example.org", website: "https://example.org", phone: "+254700" }),
    );
    const client = newClient();

    const { result } = renderHook(() => useMarketVoucherDetail(CHECKSUMMED), {
      wrapper: wrapper(client),
    });

    await waitFor(() => expect(result.current.data?.phone).toBe("+254700"));
    expect(client.getQueryData<MarketVoucherDetail>(voucherKeys.detail(CHECKSUMMED))?.phone).toBe(
      null,
    );
    expect(getVoucherInfo).toHaveBeenCalledWith(CHECKSUMMED, expect.anything());
  });

  it.each(["denied", "unavailable"] as const)(
    "refreshes staff access on focus and hides the last grant when access is %s",
    async (outcome) => {
      auth.isAuthenticated = true;
      auth.session = {
        address: "0x1111111111111111111111111111111111111111",
        role: "REGIONAL_ADMIN",
      };
      getMarketVoucher.mockResolvedValue(detail({ email: null }));
      getVoucherInfo.mockResolvedValueOnce(detail({ canViewHolders: true }));
      if (outcome === "denied") {
        getVoucherInfo.mockResolvedValueOnce(detail({ canViewHolders: false }));
      } else {
        getVoucherInfo.mockRejectedValueOnce(new Error("Could not verify access"));
      }
      const client = newClient();
      const { result } = renderHook(() => useMarketVoucherDetail(CHECKSUMMED), {
        wrapper: wrapper(client),
      });
      await waitFor(() => expect(result.current.data?.canViewHolders).toBe(true));
      expect(client.getQueryData(voucherKeys.detail(CHECKSUMMED))).not.toHaveProperty(
        "canViewHolders",
      );

      act(() => focusManager.setFocused(false));
      act(() => focusManager.setFocused(true));

      await waitFor(() => expect(result.current.data?.canViewHolders).toBe(false));
      expect(result.current.data?.name).toBe("Priscilah Malii");
      expect(result.current.privateInfo?.isError).toBe(outcome === "unavailable");
      expect(getVoucherInfo).toHaveBeenCalledTimes(2);
      expect(getMarketVoucher).toHaveBeenCalledTimes(1);
    },
  );

  it("refreshes cached detail with a no-store owner verification on receipt mount", async () => {
    const client = newClient();
    client.setQueryData(
      voucherKeys.detail(CHECKSUMMED),
      detail({ ownerAddress: "0x1111111111111111111111111111111111111111" }),
    );
    getMarketVoucher.mockResolvedValue(
      detail({ ownerAddress: "0x2222222222222222222222222222222222222222" }),
    );

    const { result } = renderHook(() => useCurrentMarketVoucherDetail(CHECKSUMMED), {
      wrapper: wrapper(client),
    });

    expect(result.current.isFetching).toBe(true);
    await waitFor(() =>
      expect(result.current.data?.ownerAddress).toBe("0x2222222222222222222222222222222222222222"),
    );
    expect(getMarketVoucher).toHaveBeenCalledWith(CHECKSUMMED, expect.anything(), {
      cache: "no-store",
    });
  });

  // The card tap and the voucher page must land on one cache entry. Without
  // this, tapping a marker then opening it refetches and the page shows a
  // loading state for data the app already had.
  it("shares one cache entry across address casings", async () => {
    getMarketVoucher.mockResolvedValue(detail());
    const client = newClient();

    const card = renderHook(() => useMarketVoucherDetail(CHECKSUMMED), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(card.result.current.data).toBeDefined());

    // The route param is whatever casing the link carried.
    const page = renderHook(() => useMarketVoucherDetail(CHECKSUMMED.toLowerCase()), {
      wrapper: wrapper(client),
    });

    // Already resolved on first render: no fetch, no pending state.
    expect(page.result.current.data?.symbol).toBe("MALII");
    expect(page.result.current.isPending).toBe(false);
    expect(getMarketVoucher).toHaveBeenCalledTimes(1);
  });

  it("does not fetch without an address", () => {
    getMarketVoucher.mockResolvedValue(detail());

    const { result } = renderHook(() => useMarketVoucherDetail(undefined), {
      wrapper: wrapper(newClient()),
    });

    expect(getMarketVoucher).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("keys distinct vouchers separately", async () => {
    const other = "0x0000000000000000000000000000000000000456";
    getMarketVoucher.mockImplementation((address: string) =>
      Promise.resolve(detail({ address: address as MarketVoucherDetail["address"] })),
    );
    const client = newClient();

    const first = renderHook(() => useMarketVoucherDetail(CHECKSUMMED), {
      wrapper: wrapper(client),
    });
    await waitFor(() => expect(first.result.current.data).toBeDefined());

    const second = renderHook(() => useMarketVoucherDetail(other), { wrapper: wrapper(client) });
    await waitFor(() => expect(second.result.current.data?.address).toBe(other));

    expect(getMarketVoucher).toHaveBeenCalledTimes(2);
  });

  // The catalog is a static bulk import; the one-minute global staleTime would
  // refetch every reopened card. See docs/TANSTACK_QUERY.md.
  it("keeps the catalog freshness policy rather than the global default", () => {
    const options = marketVoucherDetailQuery(CHECKSUMMED);

    expect(options.staleTime).toBe(10 * 60_000);
    expect(options.gcTime).toBe(30 * 60_000);
    // Asserted through the canonical factory, not a literal: the key belongs to
    // @clc/api, and duplicating its shape here would drift from it.
    expect(options.queryKey).toEqual(voucherKeys.detail(CHECKSUMMED));
  });
});
