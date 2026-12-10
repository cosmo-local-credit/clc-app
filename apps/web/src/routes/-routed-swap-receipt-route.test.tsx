import { creditRouterKeys } from "@clc/api/features/credit-router/queries";
import { voucherKeys } from "@clc/api/features/market/queries";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { Route } from "#/routes/_nav/routed-swaps/$trackingId";
import { Route as SendAmountRoute } from "#/routes/_nav/wallet/send/amount";

const WALLET = "0xA1a1A1a1A1A1A1a1A1a1a1a1a1a1A1A1A1a1A1a1";
const POOL_1 = "0xb1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1";
const POOL_2 = "0xb2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2";
const POOL_3 = "0xb3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3";
const A = "0xc1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1";
const B = "0xc2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2";
const C = "0xc3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3";
const D = "0xc4c4c4c4c4c4c4c4c4c4c4c4c4c4c4c4c4c4c4c4";
const TX = `0x${"ab".repeat(32)}`;
const TRACKING = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
const ISSUER = "0xdddddddddddddddddddddddddddddddddddddddd";

const mocks = vi.hoisted(() => ({
  layout: "mobile" as "mobile" | "desktop",
  routedSwap: vi.fn(),
  trackRelay: vi.fn(),
  getVoucher: vi.fn(),
}));

vi.mock("#/desktop/layout", () => ({ useLayout: () => mocks.layout }));
// The wallet view suites exercise the forms. Here the real amount route
// validates a handoff from the receipt and selects the appropriate view.
vi.mock("#/features/wallet/ui", () => ({ SendAmountPage: () => <h1>Amount</h1> }));
vi.mock("#/desktop/wallet/send-desk", () => ({ SendDesk: () => <h1>Send</h1> }));
vi.mock("#/features/auth/hooks/use-auth-status", () => ({
  useAuthStatus: () => ({ isAuthenticated: true, isLoading: false, address: WALLET }),
}));
vi.mock("#/lib/api/credit-router", () => ({
  creditRouterClient: { routedSwap: mocks.routedSwap },
}));
vi.mock("@clc/api/features/relayer/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@clc/api/features/relayer/client")>()),
  createRelayerClient: () => ({ trackRelay: mocks.trackRelay }),
}));
vi.mock("#/lib/api/market", () => ({
  marketClient: { getMarketVoucher: mocks.getVoucher },
}));
vi.mock("#/lib/api/pools", () => ({
  poolsClient: {
    getPoolByAddress: async (address: string) => ({
      address,
      name:
        { [POOL_1]: "Kilifi Pool", [POOL_2]: "Mombasa Pool", [POOL_3]: "Malindi Pool" }[
          address.toLowerCase()
        ] ?? "???",
    }),
  },
}));

// Keep the real prompts on both layouts without issuing review writes.
vi.mock("#/components/reviews/use-redemption-review", () => ({
  useRedemptionReview: () => ({ status: "saved" }),
}));

function voucher(address: string) {
  return {
    address,
    symbol: { [A]: "AAA", [B]: "BBB", [C]: "CCC", [D]: "DDD" }[address.toLowerCase()] ?? "???",
    decimals: 6,
    ownerAddress: ISSUER,
  };
}

const LEGS = [
  [POOL_1, A, B, "5002000", "5001400", "5001000"],
  [POOL_2, B, C, "5001000", "5000300", "5000000"],
  [POOL_3, C, D, "5000000", "4999500", "4999000"],
] as const;

function hop(index: number, settled: boolean) {
  const [pool, tokenIn, tokenOut, amountIn, out, minAmountOut] = LEGS[index]!;
  return {
    index,
    pool,
    tokenIn,
    tokenOut,
    amountIn,
    minAmountOut,
    recipient: WALLET,
    txHash: settled ? TX : null,
    block: settled ? 49254470 : null,
    logIndex: settled ? index : null,
    settledAmountIn: settled ? amountIn : null,
    quotedAmountOut: settled ? out : null,
    nominalAmountOut: settled ? out : null,
    amountOut: settled ? out : null,
    poolFee: settled ? "0" : null,
    protocolFee: settled ? "1000" : null,
    settledAt: settled ? "2026-11-13T10:00:05Z" : null,
  };
}

function receipt(settled: boolean) {
  return {
    swap: {
      trackingId: TRACKING,
      chainId: 100,
      wallet: WALLET,
      recipient: WALLET,
      tokenIn: A,
      tokenOut: C,
      amountIn: "5002000",
      minAmountOut: "5000000",
      hopCount: 2,
      bounded: true,
      deadline: 1794567890,
      createdAt: "2026-11-13T10:00:00Z",
      txHash: settled ? TX : null,
      status: settled ? "SUCCESS" : null,
      hops: [hop(0, settled), hop(1, settled)],
    },
    settled,
    bridgeRemainder: settled ? [{ voucher: B, amount: "400" }] : [],
  };
}

function renderReceipt(
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const root = createRootRoute({ component: Outlet });
  const nav = createRoute({ getParentRoute: () => root, id: "_nav", component: Outlet });
  const routedReceipt = Route.update({
    getParentRoute: () => nav,
    path: "routed-swaps/$trackingId",
  } as never);
  const amount = SendAmountRoute.update({
    getParentRoute: () => nav,
    path: "wallet/send/amount",
  } as never);
  const destinations = ["/", "pools/$poolAddress", "wallet/send"].map((path) =>
    createRoute({ getParentRoute: () => nav, path, component: () => <h1>{path}</h1> }),
  );
  const router = createRouter({
    routeTree: root.addChildren([nav.addChildren([routedReceipt, amount, ...destinations])]),
    history: createMemoryHistory({ initialEntries: [`/routed-swaps/${TRACKING}?credit=1`] }),
  });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { client, router };
}

beforeEach(() => {
  mocks.layout = "mobile";
  mocks.routedSwap.mockReset();
  mocks.trackRelay.mockReset().mockResolvedValue({ ok: true, result: { otx: [] } });
  mocks.getVoucher.mockReset().mockImplementation(async (address: string) => voucher(address));
});

/** The receipt's collapsed Details: checked closed, then opened. */
function openDetails(): HTMLDetailsElement {
  const details = screen.getByText("Details", { selector: "summary" })
    .parentElement as HTMLDetailsElement;
  expect(details.open).toBe(false);
  expect(details.querySelector("summary svg[aria-hidden='true']")).toBeTruthy();
  fireEvent.click(details.querySelector("summary")!);
  expect(details.open).toBe(true);
  return details;
}

describe("Routed swap receipt", () => {
  it.each(["mobile", "desktop"] as const)(
    "puts all post-swap actions before Details in the %s layout and redeems the exact settlement",
    async (layout) => {
      mocks.layout = layout;
      mocks.routedSwap.mockResolvedValue(receipt(true));
      const { router } = renderReceipt();
      const redeem = await screen.findByRole("link", { name: "Redeem" });
      const actions = screen.getByRole("group", { name: "Swap receipt" });
      expect(within(actions).getByRole("button", { name: "Share receipt" })).toBeTruthy();
      expect(
        within(actions).getByRole("link", { name: "Gnosisscan" }).getAttribute("href"),
      ).toContain(TX);
      expect(within(actions).getByRole("button", { name: "Done" })).toBeTruthy();
      expect(
        actions.compareDocumentPosition(screen.getByText("Details", { selector: "summary" })) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        within(actions).getByRole("link", { name: "Send CCC" }).getAttribute("href"),
      ).toContain(`token=${C}&amount=`);
      expect(mocks.getVoucher).toHaveBeenCalledWith(C, expect.anything(), { cache: "no-store" });
      expect(mocks.trackRelay).not.toHaveBeenCalled();

      const reviews = screen.getByRole("region", { name: "Reviews" });
      expect(within(reviews).getAllByText("Your review has been saved.")).toHaveLength(2);
      fireEvent.click(redeem);
      await waitFor(() => expect(router.state.location.pathname).toBe("/wallet/send/amount"));
      expect(
        await screen.findByRole("heading", { name: layout === "desktop" ? "Send" : "Amount" }),
      ).toBeTruthy();
      expect(router.state.matches.at(-1)?.search).toMatchObject({
        token: C,
        amount: "5.0003",
        recipient: ISSUER,
        returnSwapTrackingId: TRACKING,
        returnSwapCredit: 1,
      });
    },
  );

  it("leads a settled exchange with its state and amounts, and folds the swaps into Details", async () => {
    mocks.routedSwap.mockResolvedValue(receipt(true));
    renderReceipt();

    expect(await screen.findByRole("heading", { name: "Exchanged" })).toBeTruthy();
    await waitFor(() => expect(document.body.textContent).toContain("You spent5.00 AAA"));
    expect(mocks.routedSwap).toHaveBeenCalledWith(TRACKING, expect.anything());
    expect(document.body.textContent).toContain("You received5.0003 CCC");
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();

    const details = openDetails();
    await waitFor(() => expect(details.textContent).toContain("Swap 1: AAA → BBB · Kilifi Pool"));
    expect(within(details).getByRole("link", { name: "Kilifi Pool" }).getAttribute("href")).toBe(
      `/pools/${POOL_1}`,
    );
    const text = details.textContent ?? "";
    expect(text).toContain("Swap 2: BBB → CCC · Mombasa Pool");
    expect(text).toContain("Protocol fee<0.01 BBB");
    expect(text).toContain("Minimum received5.00 CCC");
    expect(text).toContain("Left in your wallet0.00 BBB");
    expect(text).toContain("Block number49254470");
    expect(within(details).getByRole("button", { name: "Copy transaction hash" })).toBeTruthy();
    // A tracking ID is shown whole, never cut down like an address.
    const copyTracking = within(details).getByRole("button", { name: "Copy tracking ID" });
    expect(copyTracking.textContent).toBe(TRACKING);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    try {
      fireEvent.click(copyTracking);
      expect(writeText).toHaveBeenCalledExactlyOnceWith(TRACKING);
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
    // The headline carries the state; nothing technical sits outside Details.
    const outside = document.body.textContent!.replace(text, "");
    expect(outside).not.toContain("Swap 1");
    expect(outside).not.toContain("Left in your wallet");
  });

  it("shows every swap of a three-swap exchange, in order, as each settles", async () => {
    const two = receipt(false);
    mocks.routedSwap.mockResolvedValue({
      ...two,
      swap: {
        ...two.swap,
        tokenOut: D,
        minAmountOut: "4999000",
        hopCount: 3,
        hops: [hop(0, true), hop(1, true), hop(2, false)],
      },
    });
    mocks.trackRelay.mockResolvedValue({ ok: true, result: { otx: [] } });
    renderReceipt();

    expect(await screen.findByRole("heading", { name: "Exchanging…" })).toBeTruthy();
    // The last swap has not settled; the quote remains a minimum, not a receipt.
    await waitFor(() => expect(document.body.textContent).toContain("Minimum received4.99 DDD"));
    const details = openDetails();
    await waitFor(() => expect(details.textContent).toContain("Swap 3: CCC → DDD · Malindi Pool"));
    const text = details.textContent ?? "";
    expect(text.indexOf("Swap 1: AAA → BBB · Kilifi Pool")).toBeLessThan(
      text.indexOf("Swap 2: BBB → CCC · Mombasa Pool"),
    );
    expect(text.indexOf("Swap 2: BBB → CCC · Mombasa Pool")).toBeLessThan(
      text.indexOf("Swap 3: CCC → DDD · Malindi Pool"),
    );
    // Swaps one and two have settled; the third is still on its way.
    expect(within(details).getAllByText("Settling…")).toHaveLength(1);
  });

  it("keeps a relayed exchange pending until its swaps settle, without a Done to leave by", async () => {
    mocks.routedSwap.mockResolvedValue(receipt(false));
    mocks.trackRelay.mockResolvedValue({ ok: true, result: { otx: [] } });
    renderReceipt();
    expect(await screen.findByRole("heading", { name: "Exchanging…" })).toBeTruthy();
    await waitFor(() => expect(document.body.textContent).toContain("You spent5.00 AAA"));
    expect(document.body.textContent).toContain("Minimum received5.00 CCC");
    expect(within(openDetails()).getAllByText("Settling…")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Redeem" })).toBeNull();
  });

  it("uses the relayer transaction link while settlement is still being indexed", async () => {
    mocks.routedSwap.mockResolvedValue(receipt(false));
    mocks.trackRelay.mockResolvedValue({
      ok: true,
      result: { otx: [{ status: "SUCCESS", txHash: TX }] },
    });
    renderReceipt();

    expect(
      (await screen.findByRole("link", { name: "Gnosisscan" })).getAttribute("href"),
    ).toContain(TX);
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Redeem" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Send CCC" })).toBeNull();
  });

  it("says an exchange failed when its transaction reverted", async () => {
    const failed = receipt(false);
    mocks.routedSwap.mockResolvedValue({
      ...failed,
      swap: { ...failed.swap, txHash: TX, status: "REVERTED" },
    });
    mocks.trackRelay.mockResolvedValue({ ok: true, result: { otx: [] } });
    const { router } = renderReceipt();
    expect(await screen.findByRole("heading", { name: "Exchange failed" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    expect(within(openDetails()).getByText("Reverted")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Redeem" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Share receipt" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: "activity" }));
  });

  it("offers Done but no payment or explorer links when the relayer fails before broadcast", async () => {
    mocks.layout = "desktop";
    mocks.routedSwap.mockResolvedValue(receipt(false));
    mocks.trackRelay.mockRejectedValue(new Error("The relayer could not broadcast this swap."));
    const { router } = renderReceipt();

    expect(await screen.findByRole("heading", { name: "Exchange failed" })).toBeTruthy();
    expect(screen.getByText("The relayer could not broadcast this swap.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Redeem" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Gnosisscan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Share receipt" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: "activity" }));
  });

  it("waits for every hop to settle, then shares and sends the net amount including dust", async () => {
    const pending = receipt(false);
    mocks.routedSwap.mockResolvedValue({
      ...pending,
      swap: { ...pending.swap, status: "SUCCESS", txHash: TX },
    });
    const { client, router } = renderReceipt();
    expect((await screen.findByRole("button", { name: "Redeem" })).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.queryByRole("link", { name: "Send CCC" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Reviews" })).toBeNull();

    const settled = receipt(true);
    mocks.routedSwap.mockResolvedValue({
      ...settled,
      swap: {
        ...settled.swap,
        hops: [hop(0, true), { ...hop(1, true), pool: POOL_1, minAmountOut: "1", amountOut: "2" }],
        minAmountOut: "1",
      },
    });
    await act(() =>
      client.invalidateQueries({ queryKey: creditRouterKeys.routedSwap(WALLET, TRACKING) }),
    );
    const send = await screen.findByRole("link", { name: "Send CCC" });
    expect(screen.getByText("0.000002 CCC")).toBeTruthy();
    expect(
      within(screen.getByRole("region", { name: "Reviews" })).getAllByRole("link"),
    ).toHaveLength(1);

    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Share receipt" }));
      expect(share).toHaveBeenCalledWith({
        title: "Swap receipt",
        text: expect.stringContaining("I swapped 5.00 AAA for 0.000002 CCC."),
      });
    } finally {
      Reflect.deleteProperty(navigator, "share");
    }
    fireEvent.click(send);
    await waitFor(() => expect(router.state.location.pathname).toBe("/wallet/send"));
    expect(router.state.location.search).toEqual({ token: C, amount: "0.000002" });
  });

  it("allows sending but not redeeming to a cached issuer after the fresh lookup fails", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(voucherKeys.detail(C), {
      ...voucher(C),
      ownerAddress: WALLET.toLowerCase(),
    });
    mocks.routedSwap.mockResolvedValue(receipt(true));
    mocks.getVoucher.mockImplementation(async (address: string) => {
      if (address === C) throw new Error("Issuer lookup failed");
      return voucher(address);
    });
    const { router } = renderReceipt(client);

    const notice = await screen.findByRole("alert");
    expect(notice.textContent).toContain("Issuer lookup failed");
    expect(screen.getByRole("button", { name: "Redeem" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("link", { name: "Send CCC" })).toBeTruthy();
    mocks.getVoucher.mockImplementation(async (address: string) => voucher(address));
    fireEvent.click(within(notice).getByRole("button", { name: "Try again" }));

    fireEvent.click(await screen.findByRole("link", { name: "Redeem" }));
    await waitFor(() => expect(router.state.location.search).toHaveProperty("recipient", ISSUER));
  });

  it("does not redeem to a cached issuer when a weak connection pauses the lookup", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const settled = receipt(true);
    mocks.routedSwap.mockResolvedValue(settled);
    client.setQueryData(creditRouterKeys.routedSwap(WALLET, TRACKING), settled);
    client.setQueryData(voucherKeys.detail(C), {
      ...voucher(C),
      ownerAddress: WALLET.toLowerCase(),
    });
    onlineManager.setOnline(false);
    try {
      const { router } = renderReceipt(client);
      await screen.findByRole("heading", { name: "Exchanged" });
      expect(screen.queryByRole("link", { name: "Redeem" })).toBeNull();
      expect(screen.getByRole("button", { name: "Redeem" }).hasAttribute("disabled")).toBe(true);
      expect(screen.getByRole("link", { name: "Send CCC" })).toBeTruthy();
      expect(mocks.getVoucher).not.toHaveBeenCalled();

      act(() => onlineManager.setOnline(true));
      fireEvent.click(await screen.findByRole("link", { name: "Redeem" }));
      await waitFor(() => expect(router.state.location.search).toHaveProperty("recipient", ISSUER));
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("does not expose another wallet's receipt or prepare its transfer", async () => {
    const foreign = receipt(true);
    mocks.routedSwap.mockResolvedValue({ ...foreign, swap: { ...foreign.swap, wallet: ISSUER } });
    renderReceipt();
    expect(await screen.findByRole("heading", { name: "Exchange unavailable" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Swap receipt" })).toBeNull();
    expect(screen.queryByText("You received")).toBeNull();
    expect(mocks.trackRelay).not.toHaveBeenCalled();
  });

  it("keeps transfer actions disabled when the final hop paid a different wallet", async () => {
    const settled = receipt(true);
    settled.swap.hops[1] = { ...hop(1, true), recipient: ISSUER };
    mocks.routedSwap.mockResolvedValue(settled);
    renderReceipt();

    await screen.findByText("You received");
    expect(screen.getByRole("button", { name: "Redeem" }).hasAttribute("disabled")).toBe(true);
    expect(screen.queryByRole("link", { name: "Send CCC" })).toBeNull();
  });

  it("retries a failed receipt read without enabling payment from unavailable data", async () => {
    mocks.routedSwap
      .mockRejectedValueOnce(new Error("Receipt unavailable"))
      .mockResolvedValue(receipt(true));
    renderReceipt();

    const notice = await screen.findByRole("alert");
    expect(notice.textContent).toContain("Receipt unavailable");
    expect(screen.queryByRole("link", { name: "Redeem" })).toBeNull();
    fireEvent.click(within(notice).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "Redeem" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not offer to redeem to a voucher with no current issuer", async () => {
    mocks.routedSwap.mockResolvedValue(receipt(true));
    mocks.getVoucher.mockImplementation(async (address: string) => ({
      ...voucher(address),
      ownerAddress: "0x0000000000000000000000000000000000000000",
    }));
    renderReceipt();

    expect(await screen.findByText("Redeem unavailable.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Redeem" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("link", { name: "Send CCC" })).toBeTruthy();
  });
});
