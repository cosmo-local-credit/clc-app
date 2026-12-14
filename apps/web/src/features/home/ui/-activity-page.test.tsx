import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { explorerTxUrl } from "@clc/core/lib/constants/chains";

import { formatTransferDate } from "#/features/wallet/logic/transfer-display";
import { CHAIN_INFO } from "#/lib/chain";
import { ActivityPage } from "./activity-page";

const ADDRESS = "0x1a3E18f7329bb8b533E5Be0D8B176eE1ed73563d" as const;

type TransferFixture = {
  id: number;
  txHash: string;
  dateBlock: string;
  direction: string;
  counterpartyAddress: string;
  senderAddress: string;
  recipientAddress: string;
  tokenAddress: string;
  tokenSymbol: string;
  tokenName: string;
  tokenDecimals: number;
  amount: string;
  success: boolean;
  uoaValue?: string;
  uoa?: string;
  hasNote?: boolean;
};

function logicalActivity(transfers: readonly TransferFixture[]) {
  return transfers.map(
    ({
      direction,
      tokenAddress,
      tokenSymbol,
      tokenName,
      tokenDecimals,
      amount,
      uoaValue,
      uoa,
      ...transfer
    }) => ({
      ...transfer,
      kind:
        transfer.senderAddress === "0x0000000000000000000000000000000000000000"
          ? "creation"
          : direction === "IN"
            ? "received"
            : "sent",
      hasNote: transfer.hasNote ?? false,
      transfer: { tokenAddress, tokenSymbol, tokenName, tokenDecimals, amount, uoaValue, uoa },
    }),
  );
}

vi.mock("#/features/wallet/hooks/use-activity-unseen", () => ({
  useActivityVisit: () => () => false,
}));

vi.mock("#/features/auth/hooks/use-auth-status", () => ({
  useAuthStatus: () => ({ isAuthenticated: true }),
}));
vi.mock("#/features/auth/hooks/use-storage-owner", () => ({
  useStorageOwner: () => ADDRESS.toLowerCase(),
}));

const routedMocks = vi.hoisted(() => ({
  routedSwaps: vi.fn(),
  getMarketVoucher: vi.fn(),
}));

vi.mock("#/lib/api/credit-router", () => ({
  creditRouterClient: { routedSwaps: routedMocks.routedSwaps },
}));

vi.mock("#/lib/api/market", () => ({
  marketClient: { getMarketVoucher: routedMocks.getMarketVoucher },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    params,
    search,
    to,
    ...props
  }: {
    children: React.ReactNode;
    params?: { voucherAddress?: string; trackingId?: string };
    search?: { from: string };
    to: string;
    "aria-label"?: string;
    className?: string;
  }) => (
    <a
      href={
        params?.trackingId
          ? to.replace("$trackingId", params.trackingId)
          : params?.voucherAddress
            ? `/vouchers/${params.voucherAddress}?${new URLSearchParams(search).toString()}`
            : "/"
      }
      {...props}
    >
      {children}
    </a>
  ),
}));

beforeEach(() => {
  routedMocks.routedSwaps.mockReset();
  routedMocks.routedSwaps.mockResolvedValue({ items: [], cursor: null });
  routedMocks.getMarketVoucher.mockReset();
  routedMocks.getMarketVoucher.mockRejectedValue(new Error("not in this test"));
});

function renderWithQueryClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ActivityPage", () => {
  it.each([
    ["deposited", "OUT", "Deposit", "To"],
    ["pool_payout", "IN", "Pay Out", "From"],
  ])(
    "renders %s with its explicit direction and matching details",
    async (kind, direction, label, relation) => {
      const pool = "0x3333333333333333333333333333333333333333";
      const item = {
        id: 1,
        kind,
        direction,
        txHash: `0x${"55".repeat(32)}`,
        dateBlock: "2026-10-20T08:00:00Z",
        success: true,
        senderAddress: kind === "deposited" ? ADDRESS : pool,
        recipientAddress: kind === "deposited" ? pool : ADDRESS,
        counterpartyAddress: pool,
        poolAddresses: [pool],
        poolName: "Community Pool",
        transfer: {
          tokenAddress: pool,
          tokenSymbol: "TEST",
          tokenName: "Test voucher",
          tokenDecimals: 6,
          amount: "1000000",
        },
      };
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          statusText: "",
          text: async () => JSON.stringify({ ok: true, result: { activity: [item] } }),
        }),
      );
      renderWithQueryClient(<ActivityPage address={ADDRESS} />);
      const row = await screen.findByRole("button", { name: new RegExp(label) });
      expect(row.textContent).toContain(relation);
      fireEvent.click(row);
      const dialog = screen.getByRole("dialog");
      expect(
        within(dialog).getByText(kind === "deposited" ? "Deposit into pool" : "Pay Out"),
      ).toBeTruthy();
      fireEvent.keyDown(document, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    },
  );

  it("renders one two-sided swap row and opens its indexed details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "",
        text: async () =>
          JSON.stringify({
            ok: true,
            result: {
              activity: [
                {
                  kind: "swapped",
                  id: 4000010,
                  txHash: `0x${"55".repeat(32)}`,
                  dateBlock: "2026-10-20T08:00:00Z",
                  success: true,
                  sent: {
                    tokenAddress: "0x1111111111111111111111111111111111111111",
                    tokenName: "My voucher",
                    tokenSymbol: "MY3R",
                    tokenDecimals: 6,
                    amount: "1000000",
                    uoaValue: "1",
                    uoa: "KES",
                  },
                  received: {
                    tokenAddress: "0x2222222222222222222222222222222222222222",
                    tokenName: "Kilifi voucher",
                    tokenSymbol: "KNSM2",
                    tokenDecimals: 6,
                    amount: "2000000",
                    uoaValue: "2",
                    uoa: "BAM",
                  },
                  protocolFee: {
                    tokenAddress: "0x2222222222222222222222222222222222222222",
                    tokenName: "Kilifi voucher",
                    tokenSymbol: "KNSM2",
                    tokenDecimals: 6,
                    amount: "10000",
                  },
                  poolAddresses: [
                    "0x3333333333333333333333333333333333333333",
                    "0x4444444444444444444444444444444444444444",
                  ],
                },
              ],
            },
          }),
      }),
    );

    renderWithQueryClient(<ActivityPage address={ADDRESS} />);

    const row = await screen.findByRole("button", { name: /swapped knsm2 for my3r/i });
    const rowText = row.textContent ?? "";
    expect(rowText).toContain("1 MY3R (1.00 KES)");
    expect(rowText).toContain("2 KNSM2 (2.00 BAM)");
    expect(rowText.indexOf("+2 KNSM2")).toBeLessThan(rowText.indexOf("−1 MY3R"));
    fireEvent.click(row);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Pools")).toBeTruthy();
    expect(within(dialog).getByText("Sent").parentElement?.textContent).toContain("1 MY3R");
    expect(within(dialog).getByText("Received").parentElement?.textContent).toContain("2 KNSM2");
    expect(within(dialog).getByText("Protocol fee")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  describe("routed exchanges", () => {
    const TRACKING = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
    const PENDING_TRACKING = "6f1c0a52-8d4e-4b87-9f3a-2d1b7c5e9a10";
    const SWAP_TX = `0x${"55".repeat(32)}`;
    const leg = (address: string, symbol: string, amount: string) => ({
      tokenAddress: address,
      tokenName: symbol,
      tokenSymbol: symbol,
      tokenDecimals: 6,
      amount,
    });
    const receipt = (
      trackingId: string,
      txHash: string | null,
      createdAt: string,
      hopCount = 2,
    ) => ({
      swap: {
        trackingId,
        chainId: 100,
        wallet: ADDRESS,
        recipient: ADDRESS,
        tokenIn: "0x1111111111111111111111111111111111111111",
        tokenOut: "0x2222222222222222222222222222222222222222",
        amountIn: "1000000",
        minAmountOut: "1990000",
        hopCount,
        bounded: true,
        deadline: 1794567890,
        createdAt,
        txHash,
        status: txHash ? "SUCCESS" : null,
        hops: [],
      },
      settled: txHash !== null,
      bridgeRemainder: [],
    });
    const swapped = {
      kind: "swapped",
      id: 4000010,
      txHash: SWAP_TX,
      dateBlock: "2026-10-20T08:00:00Z",
      success: true,
      sent: leg("0x1111111111111111111111111111111111111111", "MY3R", "1000000"),
      received: leg("0x2222222222222222222222222222222222222222", "KNSM2", "2000000"),
      poolAddresses: [
        "0x3333333333333333333333333333333333333333",
        "0x4444444444444444444444444444444444444444",
      ],
    };

    function stubActivity(activity: unknown[]) {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          statusText: "",
          text: async () => JSON.stringify({ ok: true, result: { activity } }),
        }),
      );
    }

    it("shows a routed swap as one entry with its swap count that opens its grouped receipt", async () => {
      stubActivity([swapped]);
      routedMocks.routedSwaps.mockResolvedValue({
        items: [receipt(TRACKING, SWAP_TX, "2026-10-20T07:59:58Z")],
        cursor: null,
      });
      renderWithQueryClient(<ActivityPage address={ADDRESS} />);

      const entry = await screen.findByRole("link", { name: /swapped knsm2 for my3r/i });
      expect(entry.getAttribute("href")).toBe(`/routed-swaps/${TRACKING}`);
      expect(entry.textContent).toContain("2 swaps");
      expect(screen.queryByRole("button", { name: /swapped knsm2 for my3r/i })).toBeNull();
    });

    it("counts every swap of a longer routed swap", async () => {
      stubActivity([swapped]);
      routedMocks.routedSwaps.mockResolvedValue({
        items: [receipt(TRACKING, SWAP_TX, "2026-10-20T07:59:58Z", 3)],
        cursor: null,
      });
      renderWithQueryClient(<ActivityPage address={ADDRESS} />);

      const entry = await screen.findByRole("link", { name: /swapped knsm2 for my3r/i });
      expect(entry.textContent).toContain("3 swaps");
    });

    it("lists an exchange the index has not seen yet, from the server, by time", async () => {
      stubActivity([swapped]);
      routedMocks.getMarketVoucher.mockResolvedValue({ symbol: "MY3R", decimals: 6 });
      routedMocks.routedSwaps.mockResolvedValue({
        items: [receipt(PENDING_TRACKING, null, "2026-10-21T08:00:00Z")],
        cursor: null,
      });
      renderWithQueryClient(<ActivityPage address={ADDRESS} />);

      const pending = await screen.findByRole("link", { name: /exchanging/i });
      expect(pending.getAttribute("href")).toBe(`/routed-swaps/${PENDING_TRACKING}`);
      expect(pending.textContent).toContain("2 swaps");
      await waitFor(() => expect(pending.textContent).toContain("1.00 MY3R"));
      // Newer than the indexed swap, so it leads the list.
      const rows = screen.getByRole("region", { name: "Activity" }).querySelectorAll("a, button");
      expect(rows[0]).toBe(pending);
      expect(rows[1]?.textContent).toMatch(/Swapped KNSM2 for MY3R/);
    });

    it("keeps routed entries out of a filtered search", async () => {
      stubActivity([]);
      routedMocks.routedSwaps.mockResolvedValue({
        items: [receipt(PENDING_TRACKING, null, "2026-10-21T08:00:00Z")],
        cursor: null,
      });
      renderWithQueryClient(<ActivityPage address={ADDRESS} query="my3r" />);
      expect(await screen.findByText("No activity matches these filters.")).toBeTruthy();
      expect(screen.queryByRole("link", { name: /exchanging/i })).toBeNull();
    });
  });

  it("stages type filters and applies their canonical order", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "",
        text: async () => JSON.stringify({ ok: true, result: { activity: [] } }),
      }),
    );
    const onTypesChange = vi.fn();
    renderWithQueryClient(
      <ActivityPage address={ADDRESS} types={["sent"]} onTypesChange={onTypesChange} />,
    );

    const filters = screen.getByRole("button", { name: "Filters" });
    const search = screen.getByRole("searchbox", { name: "Search activity" });
    const searchControl = search.closest('[data-slot="market-search-control"]');
    expect(filters.className).toContain("size-11");
    expect(filters.textContent).toBe("1");
    expect(filters.textContent).not.toContain("Filters");
    expect(searchControl?.contains(filters)).toBe(true);
    expect(searchControl?.className).toContain("h-11");

    fireEvent.click(filters);
    expect(
      screen.getByRole("checkbox", { name: "Sent" }).getAttribute("data-checked"),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Creation" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Swapped" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(onTypesChange).toHaveBeenCalledWith(["creation", "sent", "swapped"]);
  });

  it("restores staged filters on close and can clear all filters", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "",
        text: async () => JSON.stringify({ ok: true, result: { activity: [] } }),
      }),
    );
    const onTypesChange = vi.fn();
    renderWithQueryClient(
      <ActivityPage address={ADDRESS} types={["sent", "swapped"]} onTypesChange={onTypesChange} />,
    );

    const filters = screen.getByRole("button", { name: "Filters" });
    fireEvent.click(filters);
    let dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Sent" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Close filters" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onTypesChange).not.toHaveBeenCalled();

    fireEvent.click(filters);
    dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("checkbox", { name: "Sent" }).getAttribute("data-checked"),
    ).not.toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear filters" }));

    expect(onTypesChange).toHaveBeenCalledWith([]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("clears search and type filters from an empty filtered result", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "",
        text: async () => JSON.stringify({ ok: true, result: { activity: [] } }),
      }),
    );
    const onQueryChange = vi.fn();
    const onTypesChange = vi.fn();
    renderWithQueryClient(
      <ActivityPage
        address={ADDRESS}
        query="absent"
        types={["sent"]}
        onQueryChange={onQueryChange}
        onTypesChange={onTypesChange}
      />,
    );

    const emptyState = await screen.findByText("No activity matches these filters.");
    const panel = emptyState.closest("div");
    if (!panel) throw new Error("expected filtered empty state");
    fireEvent.click(within(panel).getByRole("button", { name: "Clear filters" }));

    expect(screen.getByRole("searchbox", { name: "Search activity" })).toHaveProperty("value", "");
    expect(onQueryChange).toHaveBeenCalledWith("");
    expect(onTypesChange).toHaveBeenCalledWith([]);
  });

  it("shows fetched account transfer history", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "",
        text: () =>
          Promise.resolve(
            JSON.stringify({
              ok: true,
              result: {
                activity: logicalActivity([
                  {
                    id: 743839,
                    txHash: "0xf6c12f66ae53435466ec44f33c7b981476f26779e93c725eb7b2afdf52577fcc",
                    dateBlock: "2026-07-01T12:20:29Z",
                    direction: "IN",
                    counterpartyAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
                    senderAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
                    recipientAddress: ADDRESS,
                    tokenAddress: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e",
                    tokenSymbol: "USD₮",
                    tokenName: "Tether USD",
                    tokenDecimals: 6,
                    amount: "1234567",
                    success: true,
                    uoaValue: "3.0864175",
                    uoa: "KES",
                  },
                ]),
              },
            }),
          ),
      }),
    );

    renderWithQueryClient(<ActivityPage address={ADDRESS} />);

    expect(await screen.findByText("Received")).toBeTruthy();
    expect(screen.getByText("1.23 USD₮")).toBeTruthy();
    expect(screen.getByText("(3.09 KES)")).toBeTruthy();
    expect(document.body.textContent).toContain("0x27c1…6c8E4");
    expect(document.body.textContent).toContain(formatTransferDate("2026-07-01T12:20:29Z"));
  });

  it("searches Core after a debounce and renders server matches without a local filter", async () => {
    const fetcher = vi.fn().mockImplementation(async (input: string) => {
      const q = new URL(input, "https://api.test").searchParams.get("q");
      const transfers =
        q === "historic"
          ? [
              {
                id: 4,
                txHash: `0x${"44".repeat(32)}`,
                dateBlock: "2020-01-01T12:00:00Z",
                direction: "IN",
                counterpartyAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
                senderAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
                recipientAddress: ADDRESS,
                tokenAddress: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e",
                tokenName: "Server voucher",
                tokenSymbol: "SV",
                tokenDecimals: 0,
                amount: "5",
                success: true,
                hasNote: false,
              },
            ]
          : [];
      return {
        ok: true,
        status: 200,
        statusText: "",
        text: async () =>
          JSON.stringify({ ok: true, result: { activity: logicalActivity(transfers) } }),
      };
    });
    vi.stubGlobal("fetch", fetcher);
    renderWithQueryClient(<ActivityPage address={ADDRESS} />);
    expect(await screen.findByText("No activity yet.")).toBeTruthy();
    const announcements = screen.getByRole("status");
    expect(announcements.getAttribute("aria-live")).toBe("polite");
    expect(announcements.getAttribute("aria-atomic")).toBe("true");
    const search = screen.getByRole("searchbox", { name: "Search activity" });
    fireEvent.change(search, { target: { value: "h" } });
    expect(screen.getByText("Type at least two characters.")).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("q=h"))).toBe(false);
    fireEvent.change(search, { target: { value: "historic" } });
    expect(await screen.findByText("5 SV")).toBeTruthy();
    expect(screen.getByRole("status")).toBe(announcements);
    expect(announcements.textContent).toBe("1 activity item shown.");
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("q=historic"))).toBe(true);
    fireEvent.change(search, { target: { value: "absent" } });
    await waitFor(() => expect(screen.queryByText("5 SV")).toBeNull());
    expect(await screen.findByText("No activity matches these filters.")).toBeTruthy();
    expect(screen.getByRole("status")).toBe(announcements);
    expect(announcements.textContent).toContain("No activity matches these filters.");
    expect(screen.getByRole("searchbox", { name: "Search activity" })).toBe(search);
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(await screen.findByText("No activity yet.")).toBeTruthy();
  });

  it("announces a failed activity request", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: "Server error",
        text: async () => JSON.stringify({ ok: false, description: "Search failed" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: "",
        text: async () => JSON.stringify({ ok: true, result: { activity: [] } }),
      });
    vi.stubGlobal("fetch", fetcher);
    renderWithQueryClient(<ActivityPage address={ADDRESS} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Couldn't load activity.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No activity yet.")).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("loads the next logical activity page when the sentinel becomes visible", async () => {
    let intersectionCallback: IntersectionObserverCallback | undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        readonly root = null;
        readonly rootMargin = "0px";
        readonly thresholds = [0];
        constructor(callback: IntersectionObserverCallback) {
          intersectionCallback = callback;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
        takeRecords() {
          return [];
        }
      },
    );
    const firstPage = Array.from({ length: 20 }, (_, index) => ({
      id: 100 - index,
      txHash: `0x${String(index + 1).padStart(64, "0")}`,
      dateBlock: "2026-10-20T08:00:00Z",
      direction: "IN",
      counterpartyAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
      senderAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
      recipientAddress: ADDRESS,
      tokenAddress: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e",
      tokenName: `Voucher ${index + 1}`,
      tokenSymbol: `V${index + 1}`,
      tokenDecimals: 0,
      amount: "1",
      success: true,
    }));
    const fetcher = vi.fn().mockImplementation(async (input: string) => {
      const isNextPage = new URL(input, "https://api.test").searchParams.has("cursor");
      return {
        ok: true,
        status: 200,
        statusText: "",
        text: async () =>
          JSON.stringify({
            ok: true,
            result: isNextPage
              ? { activity: [], last: 0 }
              : { activity: logicalActivity(firstPage), last: 81 },
          }),
      };
    });
    vi.stubGlobal("fetch", fetcher);
    renderWithQueryClient(<ActivityPage address={ADDRESS} types={["sent"]} />);

    expect(await screen.findByText("20 activity items shown.")).toBeTruthy();
    await waitFor(() => expect(intersectionCallback).toBeTypeOf("function"));
    await act(async () => {
      intersectionCallback?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });

    await waitFor(() =>
      expect(fetcher.mock.calls.some(([input]) => String(input).includes("cursor=81"))).toBe(true),
    );
  });

  it("shows zero-address receipts as created supply", async () => {
    const zeroAddress = "0x0000000000000000000000000000000000000000";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "",
        text: () =>
          Promise.resolve(
            JSON.stringify({
              ok: true,
              result: {
                activity: logicalActivity([
                  {
                    id: 743840,
                    txHash: "0xec0810051bdd353f0d3ad60bdf6c78eef8579d8d4b19d1bd7bc4f6a73cc16783",
                    dateBlock: "2026-09-30T05:27:30Z",
                    direction: "IN",
                    counterpartyAddress: zeroAddress,
                    senderAddress: zeroAddress,
                    recipientAddress: ADDRESS,
                    tokenAddress: "0xdE67c8adFC4A61e335E8a86296CDf102A9f3C658",
                    tokenSymbol: "MY3R",
                    tokenName: "my3rd",
                    tokenDecimals: 6,
                    amount: "1000000000",
                    success: true,
                  },
                ]),
              },
            }),
          ),
      }),
    );

    renderWithQueryClient(<ActivityPage address={ADDRESS} />);

    expect(await screen.findByText("Created")).toBeTruthy();
    expect(screen.getByText("New supply")).toBeTruthy();
    expect(screen.getByText("1000 MY3R")).toBeTruthy();
    expect(document.body.textContent).not.toContain("0x0000");
  });

  it("opens transfer details in a sharp bottom sheet", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "",
        text: () =>
          Promise.resolve(
            JSON.stringify({
              ok: true,
              result: {
                activity: logicalActivity([
                  {
                    id: 743839,
                    txHash: "0xf6c12f66ae53435466ec44f33c7b981476f26779e93c725eb7b2afdf52577fcc",
                    dateBlock: "2026-07-01T12:20:29Z",
                    direction: "IN",
                    counterpartyAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
                    senderAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
                    recipientAddress: ADDRESS,
                    tokenAddress: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e",
                    tokenSymbol: "USD₮",
                    tokenName: "Tether USD",
                    tokenDecimals: 6,
                    amount: "1234567",
                    success: true,
                    uoaValue: "3.0864175",
                    uoa: "KES",
                  },
                ]),
              },
            }),
          ),
      }),
    );

    renderWithQueryClient(<ActivityPage address={ADDRESS} />);
    fireEvent.click(await screen.findByRole("button", { name: /received/i }));

    expect(screen.getByText("Received voucher")).toBeTruthy();
    expect(screen.getByText("Status")).toBeTruthy();
    expect(screen.getByText("Confirmed")).toBeTruthy();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("From")).toBeTruthy();
    expect(within(dialog).getByText("To")).toBeTruthy();
    expect(within(dialog).getByText("Amount").parentElement?.textContent).toContain("1.23 USD₮");
    expect(within(dialog).getByText("Amount").parentElement?.textContent).toContain("3.09 KES");
    expect(within(dialog).getByRole("link", { name: "View voucher" }).getAttribute("href")).toBe(
      "/vouchers/0x48065fbbe25f71c9282ddf5e1cd6d6a887483d5e?from=wallet",
    );
    expect(document.body.textContent).toContain(formatTransferDate("2026-07-01T12:20:29Z"));
    expect(document.body.textContent).toContain("0x1a3E18f7329bb8b533E5Be0D8B176eE1ed73563d");
    // From the chain table, not a literal: this suite runs on whichever chain
    // the build points at, and "celoscan.io" passed only until one pointed at
    // Gnosis.
    expect(screen.getByRole("link", { name: "View on block explorer" })).toHaveProperty(
      "href",
      explorerTxUrl(
        CHAIN_INFO,
        "0xf6c12f66ae53435466ec44f33c7b981476f26779e93c725eb7b2afdf52577fcc",
      ),
    );
  });

  it("marks only the transfers that carry a private message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "",
        text: () =>
          Promise.resolve(
            JSON.stringify({
              ok: true,
              result: {
                activity: logicalActivity([
                  {
                    id: 743839,
                    txHash: "0xf6c12f66ae53435466ec44f33c7b981476f26779e93c725eb7b2afdf52577fcc",
                    dateBlock: "2026-07-01T12:20:29Z",
                    direction: "IN",
                    counterpartyAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
                    senderAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
                    recipientAddress: ADDRESS,
                    tokenAddress: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e",
                    tokenSymbol: "USD₮",
                    tokenName: "Tether USD",
                    tokenDecimals: 6,
                    amount: "1234567",
                    success: true,
                    hasNote: true,
                  },
                  {
                    id: 743838,
                    txHash: "0x0ab4f0dd3a4f4a2f8a0b6f1dbe0b5a0c1b2d3e4f5061728394a5b6c7d8e9f001",
                    dateBlock: "2026-07-01T11:02:14Z",
                    direction: "OUT",
                    counterpartyAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
                    senderAddress: ADDRESS,
                    recipientAddress: "0x27c1B2724F9075878b5A8D19B1b056c72C16c8E4",
                    tokenAddress: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e",
                    tokenSymbol: "USD₮",
                    tokenName: "Tether USD",
                    tokenDecimals: 6,
                    amount: "500000",
                    success: true,
                    hasNote: false,
                  },
                ]),
              },
            }),
          ),
      }),
    );

    renderWithQueryClient(<ActivityPage address={ADDRESS} />);

    // The badge is decorative, so the row's accessible name is what a screen
    // reader gets and what this asserts on.
    expect(await screen.findByRole("button", { name: /received.*has a message/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^sent/i })).toBeTruthy();
    expect(screen.getAllByText("Has a message")).toHaveLength(1);
  });
});
