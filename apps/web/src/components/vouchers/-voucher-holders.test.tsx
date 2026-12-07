import { voucherKeys } from "@clc/api/features/market/queries";
import { activateLocale } from "@clc/i18n/index";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createContext, useContext } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { stubIntersectionObserver } from "#/lib/-fixtures/intersection-observer";
import { VoucherHolders, VoucherHoldersLink, voucherHolderAccess } from "./voucher-holders";

const voucher = "0x9999999999999999999999999999999999999999";
const issuer = "0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const peer = "0xBbBBBBbBBbBbbbbBBbBbbbbBBbBbbbbBbBbbBBbB";
const external = "0x1111111111111111111111111111111111111111";
const privatePeer = "0x2222222222222222222222222222222222222222";
const access = { viewer: issuer.toLowerCase(), chainId: 100 };
const ViewerContext = createContext(access);
const items = [
  { address: peer, displayName: "Public name", canMessage: true, hasPublicProfile: true },
  { address: issuer, displayName: "Issuer stock", hasPublicProfile: true },
  { address: external },
  { address: privatePeer, canMessage: true },
  ...Array.from({ length: 16 }, (_, i) => ({
    address: `0x${(i + 2).toString(16).padStart(40, "0")}`,
    displayName: `Holder ${i + 5}`,
  })),
].map((row, i) => ({
  displayName: null,
  canMessage: false,
  hasPublicProfile: false,
  balanceRaw: i === 0 ? "9007199254740993157" : i === 1 ? "20000000" : "2",
  ...row,
}));

vi.mock("#/features/auth/hooks/use-auth-status", () => ({
  useAuthStatus: () => ({ state: "authenticated", isAuthenticated: true }),
}));

function page(rows = items, nextCursor: string | null = "test-next") {
  return { items: rows, nextCursor, decimals: 7, symbol: "COMM" };
}

function reply(result: unknown, status = 200) {
  return new Response(JSON.stringify({ ok: status === 200, result, description: "Holders" }), {
    status,
  });
}

async function mount({
  search = "",
  mode = "panel",
}: { search?: string; mode?: "panel" | "link" } = {}) {
  const client = new QueryClient();
  const root = createRootRoute();
  const detail = createRoute({
    getParentRoute: () => root,
    path: "/vouchers/$voucherAddress",
    validateSearch: (value: Record<string, unknown>) => value,
    component: () => {
      const { tab, holderView } = detail.useSearch();
      return (
        <VoucherHolders
          address={voucher}
          access={useContext(ViewerContext)}
          open={tab === "holders"}
          all={holderView === "all"}
        />
      );
    },
  });
  const home = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => (mode === "link" ? <VoucherHoldersLink address={voucher} /> : null),
  });
  const profile = createRoute({ getParentRoute: () => root, path: "/profiles/$address" });
  const router = createRouter({
    routeTree: root.addChildren([detail, home, profile]),
    history: createMemoryHistory({
      initialEntries: [mode === "link" ? "/?tab=market&view=map" : `/vouchers/${voucher}${search}`],
    }),
  });
  await router.load();
  const tree = (viewer: typeof access) => (
    <QueryClientProvider client={client}>
      <ViewerContext.Provider value={viewer}>
        <RouterProvider router={router} />
      </ViewerContext.Provider>
    </QueryClientProvider>
  );
  const view = render(tree(access));
  return {
    ...view,
    client,
    router,
    changeViewer: (address: string) => {
      view.rerender(tree({ viewer: address.toLowerCase(), chainId: 100 }));
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("voucher holders", () => {
  it("waits until visible, expands the same first page, pages on demand, and preserves URL history", async () => {
    const observer = stubIntersectionObserver();
    const fetch = vi.fn((url: string) =>
      Promise.resolve(
        new URL(url).searchParams.has("cursor")
          ? reply(
              page(
                [
                  {
                    ...items[0],
                    address: "0x8888888888888888888888888888888888888888",
                    displayName: "Next holder",
                  },
                ],
                null,
              ),
            )
          : reply(page()),
      ),
    );
    vi.stubGlobal("fetch", fetch);
    const { router } = await mount({ search: "?from=wallet" });
    const button = screen.getByRole("button", { name: "View holders" });
    act(() => observer.hide(button));
    expect(fetch).not.toHaveBeenCalled();
    act(() => observer.reveal(button));
    const name = await screen.findByText("Public name");
    const holder = within(name.closest("li")!);
    expect(holder.getByText("900,719,925,474.0993157")).toBeTruthy();
    expect(holder.getByText("COMM").getAttribute("dir")).toBe("ltr");
    expect(holder.getByRole("link", { name: "Message" }).getAttribute("href")).toContain(
      `messageTo=${peer}`,
    );
    expect(holder.getByRole("link", { name: "Profile" }).getAttribute("href")).toBe(
      `/profiles/${peer}`,
    );
    const stock = within(screen.getByText("Issuer stock").closest("li")!);
    expect(stock.getByText("2")).toBeTruthy();
    expect(stock.getByRole("link", { name: "Profile" }).getAttribute("href")).toBe(
      `/profiles/${issuer}`,
    );
    expect(stock.queryByRole("link", { name: "Message" })).toBeNull();
    const unknown = within(screen.getByTitle(external).closest("li")!);
    expect(unknown.getByText("0.0000002")).toBeTruthy();
    expect(unknown.queryByRole("link")).toBeNull();
    const privateHolder = within(screen.getByTitle(privatePeer).closest("li")!);
    expect(privateHolder.getByRole("link", { name: "Message" }).getAttribute("href")).toContain(
      `messageTo=${privatePeer}`,
    );
    expect(privateHolder.queryByRole("link", { name: "Profile" })).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);

    fireEvent.click(screen.getByRole("link", { name: "View all" }));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(20));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(router.state.location.search).toMatchObject({
      from: "wallet",
      tab: "holders",
      holderView: "all",
    });
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await screen.findByText("Next holder");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(new URL(fetch.mock.calls[1][0]).searchParams.get("cursor")).toBe("test-next");
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    act(() => router.history.back());
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(5));
    act(() => router.history.forward());
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(21));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("links from the map without requesting data, then shows a true empty state on the detail page", async () => {
    const fetch = vi.fn(() => Promise.resolve(reply(page([], null))));
    vi.stubGlobal("fetch", fetch);
    const { router } = await mount({ mode: "link" });
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("link", { name: "View holders" }));
    await screen.findByText("No indexed holder balances yet.");
    expect(router.state.location.search).toMatchObject({ from: "market", tab: "holders" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("localizes exact amounts without changing the voucher ticker direction", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(reply(page([items[0]], null)))),
    );
    await activateLocale("ar");
    try {
      await mount({ search: "?tab=holders" });
      expect(await screen.findByText("٩٠٠٬٧١٩٬٩٢٥٬٤٧٤٫٠٩٩٣١٥٧")).toBeTruthy();
      expect(screen.getByText("COMM").getAttribute("dir")).toBe("ltr");
    } finally {
      await activateLocale("en");
    }
  });

  it("retries a failed next page, then drops the private rows and cache on permission loss", async () => {
    const fetch = vi.fn((url: string) =>
      Promise.resolve(new URL(url).searchParams.has("cursor") ? reply(null, 503) : reply(page())),
    );
    vi.stubGlobal("fetch", fetch);
    const { client } = await mount({ search: "?tab=holders&holderView=all" });
    await screen.findByText("Public name");
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await screen.findByRole("alert");
    expect(screen.getAllByRole("listitem")).toHaveLength(20);
    fetch.mockResolvedValueOnce(reply(null, 403));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByText("Public name")).toBeNull());
    await waitFor(() =>
      expect(client.getQueryState(voucherKeys.holders(issuer, 100, voucher))).toBeUndefined(),
    );
    expect(new URL(fetch.mock.calls[2][0]).searchParams.get("cursor")).toBe("test-next");
    fetch.mockResolvedValueOnce(reply(page([], null)));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("No indexed holder balances yet.");
    expect(new URL(fetch.mock.calls[3][0]).searchParams.has("cursor")).toBe(false);
  });

  it("cancels obsolete reads and isolates balances when the wallet changes", async () => {
    const fetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    vi.stubGlobal("fetch", fetch);
    const { client, changeViewer } = await mount({ search: "?tab=holders" });
    await screen.findByRole("status");
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockResolvedValueOnce(reply(page([], null)));
    changeViewer(peer);
    await screen.findByText("No indexed holder balances yet.");
    expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(client.getQueryData(voucherKeys.holders(peer, 100, voucher))).toBeDefined();
    await waitFor(() =>
      expect(client.getQueryState(voucherKeys.holders(issuer, 100, voucher))).toBeUndefined(),
    );
  });

  it("recovers from a first-page failure even when there is no intersection observer", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(reply(null, 503))
      .mockResolvedValueOnce(reply(page([], null)));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("IntersectionObserver", undefined);
    await mount();
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "View holders" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("No indexed holder balances yet.");
  });

  it("preserves owner access and excludes unsupported chains and recovery-only sessions", () => {
    const session = { address: issuer, chainId: 100, role: "ADMIN" };
    const auth = { isAuthenticated: true, session };
    expect(voucherHolderAccess(auth, 100, false)).toBeUndefined();
    expect(
      voucherHolderAccess({ isAuthenticated: false, session: null }, 100, true),
    ).toBeUndefined();
    expect(
      voucherHolderAccess(
        { ...auth, session: { ...session, accountLifecycle: "RETIREMENT_SCHEDULED" } },
        100,
        true,
        true,
      ),
    ).toBeUndefined();
    expect(voucherHolderAccess(auth, null, true)).toBeUndefined();
    expect(voucherHolderAccess(auth, 100, true)).toEqual(access);
  });

  it.each(["ADMIN", "SUPERADMIN", "REGIONAL_ADMIN"] as const)(
    "requires a positive private capability for a non-owner %s",
    (role) => {
      const auth = { isAuthenticated: true, session: { address: issuer, chainId: 100, role } };
      expect(voucherHolderAccess(auth, 100, false, true)).toEqual(access);
      expect(voucherHolderAccess(auth, 100, false, false)).toBeUndefined();
    },
  );

  it("does not accept a staff capability for an ordinary non-owner", () => {
    const auth = {
      isAuthenticated: true,
      session: { address: issuer, chainId: 100, role: "USER" },
    };
    expect(voucherHolderAccess(auth, 100, false, true)).toBeUndefined();
  });
});
