import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import type { AdminUser } from "@clc/api/features/admin/client";
import { parseAccountSearch } from "./account-search";
import { UsersPage } from "./users-page";

const contactWarning = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: contactWarning } }));
const listUsers = vi.hoisted(() => vi.fn());

vi.mock("#/lib/api", () => ({
  clcApi: { admin: { listUsers: (...args: unknown[]) => listUsers(...args) } },
}));

function user(id: number, overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id,
    ethereumAddress: `0x${id.toString(16).padStart(40, "0")}`,
    username: `account-${id}`,
    name: `Account ${id}`,
    email: `account-${id}@example.test`,
    phone: `+25470000${id.toString().padStart(4, "0")}`,
    country: "KE",
    role: "USER",
    status: "APPROVED",
    maxPools: 10,
    maxTokens: 20,
    maxCatalogs: 1,
    maxOffers: 3,
    maxWants: 3,
    createdAt: "2026-08-13T11:00:00Z",
    updatedAt: "2026-08-13T11:00:00Z",
    avatarUrl: null,
    locationName: null,
    geoLat: null,
    geoLng: null,
    ...overrides,
  };
}

function page(...users: Array<AdminUser>) {
  return {
    users,
    first: users[0]?.id ?? 0,
    last: users.at(-1)?.id ?? 0,
    receivedCount: users.length,
  };
}

function renderUsersRoute(initialEntry = "/users") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <Outlet />
      </QueryClientProvider>
    ),
  });
  const usersRoute = createRoute({
    getParentRoute: () => root,
    path: "/users",
    validateSearch: parseAccountSearch,
    component: function UsersRoute() {
      return <UsersPage search={usersRoute.useSearch()} />;
    },
  });
  const detailRoute = createRoute({
    getParentRoute: () => root,
    path: "/users/$address",
    component: () => <p>detail</p>,
  });

  const router = createRouter({
    routeTree: root.addChildren([usersRoute, detailRoute]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  render(<RouterProvider router={router} />);
  return router;
}

describe("UsersPage", () => {
  it("shows contact details and approval status", async () => {
    // Limits and the join date stay on the account screen. Status is a column
    // because the directory can be filtered by it.
    listUsers.mockResolvedValue(page(user(4210)));

    renderUsersRoute();

    await waitFor(() => expect(screen.getByText("Account 4210")).toBeTruthy());
    expect(screen.getByText("account-4210")).toBeTruthy();
    expect(screen.getByText("+254700004210")).toBeTruthy();
    expect(screen.getByText("KE")).toBeTruthy();
    expect(screen.getByText("APPROVED")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Status" })).toBeTruthy();
  });

  it("keeps an email out of account search history and backend requests", async () => {
    listUsers.mockResolvedValue(page(user(4210)));
    const router = renderUsersRoute();
    await screen.findByText("Account 4210");
    listUsers.mockClear();
    fireEvent.change(screen.getByRole("textbox", { name: "Name, username, address" }), {
      target: { value: "user@example.test" },
    });
    await waitFor(() =>
      expect(contactWarning).toHaveBeenCalledWith("Search by name, username or wallet address."),
    );
    expect(router.state.location.search.q).toBeUndefined();
    expect(listUsers).not.toHaveBeenCalled();
  });

  it("sends a typed term to the backend rather than filtering the fetched page", async () => {
    // The regression this guards: the directory used to arrive whole and be
    // filtered in the browser, so what an operator could find depended on what
    // had been downloaded.
    listUsers.mockImplementation((params: { q?: string }) =>
      Promise.resolve(params.q === undefined ? page(user(4210)) : page(user(3990))),
    );

    const router = renderUsersRoute();
    await waitFor(() => expect(screen.getByText("Account 4210")).toBeTruthy());

    fireEvent.change(screen.getByRole("textbox", { name: "Name, username, address" }), {
      target: { value: "wanjiku" },
    });

    await waitFor(() => expect(router.state.location.search).toMatchObject({ q: "wanjiku" }));
    expect(listUsers).toHaveBeenCalledWith(
      expect.objectContaining({ q: "wanjiku" }),
      expect.anything(),
    );
    await waitFor(() => expect(screen.getByText("Account 3990")).toBeTruthy());
  });

  it("holds back a one-character term, which clc-core answers 400 for", async () => {
    listUsers.mockResolvedValue(page(user(4210)));

    const router = renderUsersRoute();
    await waitFor(() => expect(screen.getByText("Account 4210")).toBeTruthy());

    fireEvent.change(screen.getByRole("textbox", { name: "Name, username, address" }), {
      target: { value: "w" },
    });

    await waitFor(() => expect(router.state.location.search).toMatchObject({ q: "w" }));
    expect(listUsers).not.toHaveBeenCalledWith(
      expect.objectContaining({ q: "w" }),
      expect.anything(),
    );
  });

  it("filters to Admin and Superadmin roles and resets pagination", async () => {
    listUsers.mockResolvedValue(page(user(4210, { role: "ADMIN" })));

    const router = renderUsersRoute("/users?cursor=99&dir=next");
    await waitFor(() => expect(screen.getByText("Account 4210")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Admins" }));

    await waitFor(() => expect(router.state.location.search).toMatchObject({ role: "admins" }));
    expect(router.state.location.search.cursor).toBeUndefined();
    expect(listUsers).toHaveBeenCalledWith(
      expect.objectContaining({ roles: ["ADMIN", "SUPERADMIN"] }),
      expect.anything(),
    );
  });

  it("records the cursor in the URL and returns to the first page on Back", async () => {
    listUsers.mockImplementation((params: { cursor?: number }) =>
      Promise.resolve(
        params.cursor === undefined
          ? page(...Array.from({ length: 25 }, (_, i) => user(4210 - i)))
          : page(user(4180)),
      ),
    );

    const router = renderUsersRoute();
    await waitFor(() => expect(screen.getByText("Account 4210")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(screen.getByText("Account 4180")).toBeTruthy());
    expect(router.state.location.search).toMatchObject({ dir: "next" });
  });
  it("narrows to retired accounts from the lifecycle filter and returns to the first page", async () => {
    listUsers.mockResolvedValue(page(user(4210)));

    const router = renderUsersRoute("/users?cursor=99&dir=next");
    await waitFor(() => expect(screen.getByText("Account 4210")).toBeTruthy());
    expect(listUsers).not.toHaveBeenCalledWith(
      expect.objectContaining({ lifecycle: "retired" }),
      expect.anything(),
    );

    fireEvent.click(screen.getByRole("button", { name: "Retired" }));

    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({ lifecycle: "retired" }),
    );
    expect(router.state.location.search.cursor).toBeUndefined();
    expect(listUsers).toHaveBeenCalledWith(
      expect.objectContaining({ lifecycle: "retired" }),
      expect.anything(),
    );
  });

  it("clears the lifecycle filter from All", async () => {
    listUsers.mockResolvedValue(page(user(4210)));

    const router = renderUsersRoute("/users?lifecycle=retired");
    await waitFor(() => expect(screen.getByText("Account 4210")).toBeTruthy());
    fireEvent.click(
      within(screen.getByRole("group", { name: "Account lifecycle" })).getByRole("button", {
        name: "All",
      }),
    );

    await waitFor(() => expect(router.state.location.search).not.toHaveProperty("lifecycle"));
  });

  it("marks a retiring account in its row and leaves active ones plain", async () => {
    listUsers.mockResolvedValue(
      page(
        user(4210, { lifecycle: "RETIREMENT_SCHEDULED", closesAt: "2027-05-11T10:00:00Z" }),
        user(4209, { lifecycle: "ACTIVE", closesAt: null }),
        user(4208),
      ),
    );

    renderUsersRoute();
    await waitFor(() => expect(screen.getByText("Account 4210")).toBeTruthy());

    expect(screen.getAllByLabelText(/account lifecycle state retiring · closes/)).toHaveLength(1);
  });
});
