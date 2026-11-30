import { BackendApiError } from "@clc/api/client/errors";
import { catalogKeys } from "@clc/api/features/catalogs/queries";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const OWNER = "0x1a3E18f7329bb8b533E5Be0D8B176eE1ed73563d";

const { detail, members, update, remove, success, auth } = vi.hoisted(() => ({
  detail: vi.fn(),
  members: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  success: vi.fn(),
  auth: { address: "", role: "USER" },
}));

vi.mock("#/lib/api/catalogs", () => ({ catalogsClient: { detail, members, update, remove } }));
vi.mock("sonner", () => ({ toast: { success } }));
vi.mock("#/features/auth/hooks/use-auth-status", () => ({
  useAuthStatus: () => ({ isAuthenticated: true, session: auth }),
}));
vi.mock("#/hooks/use-deployment", () => ({
  tokenTagsQueryKey: ["deployments", "token-tags"],
  useTokenTags: () => ({ data: ["Food"], isError: false, isPending: false, refetch: vi.fn() }),
}));
vi.mock("#/lib/api/storage", () => ({ isStorageConfigured: false }));
vi.mock("#/components/ui/image-upload-field", () => ({
  ImageUploadField: ({ label }: { label: string }) => <div>{label}</div>,
}));
vi.mock("#/components/ui/location-picker", () => ({
  LocationPicker: () => <div data-testid="location-picker" />,
}));
vi.mock("#/components/auth/authenticated-details-gate", () => ({
  AuthenticatedDetailsGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("#/components/messaging/resource-owner-contact", () => ({
  ResourceMessageButton: ({ context }: { context?: { kind: string; resourceId: string } }) => (
    <a href={`/?messageKind=${context?.kind}&messageResource=${context?.resourceId}`}>Message</a>
  ),
  ResourceOwnerContact: ({ ownerAddress }: { ownerAddress: string }) => (
    <div data-testid="catalog-owner-contact">{ownerAddress}</div>
  ),
}));

import { CatalogDesk } from "./catalog-desk";

const CATALOG = {
  id: "7",
  name: "Kilifi Traders",
  description: "Pools and vouchers around Kilifi.",
  imageUrl: null,
  locationName: "Kilifi, Kenya",
  geoLat: -3.51,
  geoLng: 39.9,
  ownerAddress: OWNER,
  poolCount: 0,
  voucherCount: 0,
  distanceMeters: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  tags: ["Food"],
};

/** The real route has no `validateSearch`; neither does this one. */
function mountAt(
  entry: string,
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const root = createRootRoute({ component: Outlet });
  const catalog = createRoute({
    getParentRoute: () => root,
    path: "/catalogs/$catalogId",
    component: () => <CatalogDesk id="7" />,
  });
  const wallet = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => <h1>Wallet</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([catalog, wallet]),
    history: createMemoryHistory({ initialEntries: [entry] }),
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  auth.address = OWNER;
  auth.role = "USER";
  detail.mockResolvedValue(CATALOG);
  members.mockResolvedValue({ items: [], nextCursor: null });
  update.mockResolvedValue({ ...CATALOG, name: "Kilifi Traders Co-op" });
  remove.mockResolvedValue("7");
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("CatalogDesk edit inspector", () => {
  it("places the owner contact after both member sections", async () => {
    mountAt("/catalogs/7");
    const owner = await screen.findByTestId("catalog-owner-contact");
    const pools = (await screen.findByRole("heading", { name: "Pools" })).closest("section");
    const vouchers = (await screen.findByRole("heading", { name: "Vouchers" })).closest("section");
    if (!pools || !vouchers) throw new Error("expected Catalog member sections");

    const message = screen.getByRole("link", { name: "Message" });
    expect(message.getAttribute("href")).toBe("/?messageKind=catalog&messageResource=7");
    expect(message.compareDocumentPosition(pools) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(pools.compareDocumentPosition(owner) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(vouchers.compareDocumentPosition(owner) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("defers member thumbnails while keeping the primary picture eager", async () => {
    const cover = "https://storage.example/catalog.webp";
    const thumbnail = "https://storage.example/pool.webp";
    detail.mockResolvedValue({ ...CATALOG, imageUrl: cover, poolCount: 1 });
    members.mockImplementation((_, kind) =>
      Promise.resolve({
        items:
          kind === "pool"
            ? [{ id: "54", address: OWNER, name: "Kilifi Pool", imageUrl: thumbnail }]
            : [],
        nextCursor: null,
      }),
    );
    mountAt("/catalogs/7");

    const row = await screen.findByRole("link", { name: "Kilifi Pool" });
    const image = row.querySelector("img");
    expect(image?.src).toBe(thumbnail);
    expect(image?.getAttribute("loading")).toBe("lazy");
    expect([image?.width, image?.height]).toEqual([34, 34]);
    expect(document.querySelector(`img[src="${cover}"]`)?.getAttribute("loading")).toBeNull();
  });

  it("recovers from a failed initial catalog read when retried", async () => {
    detail.mockRejectedValueOnce(new BackendApiError(503, "Offline"));
    mountAt("/catalogs/7");

    await screen.findByRole("heading", { name: "Couldn't load catalogs." });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("heading", { name: "Kilifi Traders" })).toBeTruthy();
    expect(detail).toHaveBeenCalledTimes(2);
  });

  it("retains the title and member rows on a failed refresh but honors a later 404", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    members.mockImplementation((_id, kind) =>
      Promise.resolve({
        items:
          kind === "pool"
            ? [{ id: "54", address: OWNER, name: "Kilifi Pool", imageUrl: null }]
            : [],
        nextCursor: null,
      }),
    );
    mountAt("/catalogs/7", queryClient);
    const row = await screen.findByRole("link", { name: "Kilifi Pool" });
    const title = screen.getByRole("heading", { name: "Kilifi Traders" });

    detail.mockRejectedValueOnce(new BackendApiError(503, "Offline"));
    members.mockRejectedValueOnce(new BackendApiError(503, "Offline"));
    await act(() =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: catalogKeys.detail("7") }),
        queryClient.invalidateQueries({ queryKey: catalogKeys.members("7", "pool") }),
      ]),
    );

    expect(await screen.findByText("Couldn't load catalogs.")).toBeTruthy();
    expect(screen.getByText("Couldn't load catalog items.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Kilifi Traders" })).toBe(title);
    expect(screen.getByRole("link", { name: "Kilifi Pool" })).toBe(row);

    detail.mockRejectedValueOnce(new BackendApiError(404, "Not found"));
    const detailNotice = screen.getByText("Couldn't load catalogs.").parentElement as HTMLElement;
    fireEvent.click(within(detailNotice).getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("heading", { name: "Catalog not found." })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Kilifi Pool" })).toBeNull();
  });

  it("opens as ?edit, takes focus, and Back closes it", async () => {
    const router = mountAt("/catalogs/7");
    const edit = await screen.findByRole("button", { name: "Edit catalog" });
    expect(screen.queryByRole("complementary", { name: "Edit catalog" })).toBeNull();
    edit.focus();

    fireEvent.click(edit);

    const inspector = await screen.findByRole("complementary", { name: "Edit catalog" });
    expect(router.state.location.search).toMatchObject({ edit: true });
    expect(edit.getAttribute("aria-expanded")).toBe("true");
    await waitFor(() => expect(inspector.contains(document.activeElement)).toBe(true));
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Kilifi Traders");

    act(() => router.history.back());
    await waitFor(() =>
      expect(screen.queryByRole("complementary", { name: "Edit catalog" })).toBeNull(),
    );
    expect(router.state.location.search).not.toHaveProperty("edit");
  });

  it("closes on Escape and returns focus to the button that opened it", async () => {
    const router = mountAt("/catalogs/7");
    const edit = await screen.findByRole("button", { name: "Edit catalog" });
    edit.focus();
    fireEvent.click(edit);
    const inspector = await screen.findByRole("complementary", { name: "Edit catalog" });
    await waitFor(() => expect(inspector.contains(document.activeElement)).toBe(true));

    fireEvent.keyDown(document.activeElement ?? inspector, { key: "Escape" });

    await waitFor(() =>
      expect(screen.queryByRole("complementary", { name: "Edit catalog" })).toBeNull(),
    );
    expect(router.state.location.search).not.toHaveProperty("edit");
    expect(document.activeElement).toBe(edit);
  });

  it("opens from a direct link, and closing it lands on the catalog without adding history", async () => {
    const router = mountAt("/catalogs/7?edit=true");
    await screen.findByRole("complementary", { name: "Edit catalog" });
    const entries = router.history.length;

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    await waitFor(() =>
      expect(screen.queryByRole("complementary", { name: "Edit catalog" })).toBeNull(),
    );
    expect(router.state.location.pathname).toBe("/catalogs/7");
    expect(router.state.location.search).not.toHaveProperty("edit");
    // Replaced, not pushed: Back does not reopen the editor.
    expect(router.history.length).toBe(entries);
  });

  it("closes after a save by popping the entry it pushed", async () => {
    const router = mountAt("/catalogs/7");
    fireEvent.click(await screen.findByRole("button", { name: "Edit catalog" }));
    await screen.findByRole("complementary", { name: "Edit catalog" });
    // Opening pushed an entry on top of the catalog page.
    expect(router.history.location.state.__TSR_index).toBe(1);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kilifi Traders Co-op" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(update).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole("complementary", { name: "Edit catalog" })).toBeNull(),
    );
    expect(router.state.location.search).not.toHaveProperty("edit");
    // Popped, not stacked: the catalog page is the entry we are on again.
    expect(router.history.location.state.__TSR_index).toBe(0);
  });

  it("confirms deletion and navigates to Wallet", async () => {
    const router = mountAt("/catalogs/7?edit=true");
    await screen.findByRole("complementary", { name: "Edit catalog" });

    fireEvent.click(screen.getByRole("button", { name: "Delete catalog" }));
    const dialog = screen.getByRole("dialog", { name: "Delete this catalog?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Delete this catalog?" })).toBeNull();
    expect(remove).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete catalog" }));
    const reopenedDialog = screen.getByRole("dialog", { name: "Delete this catalog?" });
    fireEvent.click(within(reopenedDialog).getByRole("button", { name: "Delete catalog" }));

    await waitFor(() => expect(remove).toHaveBeenCalledExactlyOnceWith("7"));
    expect(await screen.findByRole("heading", { name: "Wallet" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/");
    expect(router.state.location.search).toMatchObject({ tab: "wallet" });
    expect(success).toHaveBeenCalledWith("Catalog deleted.");
  });

  it("keeps the editor closed for someone who does not own the catalog", async () => {
    auth.address = "0x0000000000000000000000000000000000000001";
    mountAt("/catalogs/7?edit=true");

    await screen.findByRole("heading", { level: 1, name: "Kilifi Traders" });
    expect(screen.queryByRole("button", { name: "Edit catalog" })).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Edit catalog" })).toBeNull();
  });

  it("lets an admin edit another owner's catalog and manage members without deleting it", async () => {
    auth.address = "0x0000000000000000000000000000000000000001";
    auth.role = "ADMIN";
    mountAt("/catalogs/7?edit=true");

    const editor = await screen.findByRole("complementary", { name: "Edit catalog" });
    expect(within(editor).getByRole("button", { name: "Save changes" })).toBeTruthy();
    expect(within(editor).queryByRole("button", { name: "Delete catalog" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add a pool" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add a voucher" })).toBeTruthy();
  });

  it("lays Pools and Vouchers out by the room the pane has", async () => {
    mountAt("/catalogs/7");
    const pools = await screen.findByRole("heading", { level: 2, name: "Pools" });

    const pair = pools.closest(".grid.items-start") as HTMLElement;
    expect(pair.className).toContain("grid-cols-1");
    expect(pair.className).toContain("@min-[44rem]:grid-cols-2");
  });
});
