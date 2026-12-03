import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { NotificationsSection } from "#/components/messaging/notifications-section";
import { ListingNotifications, useListingNotifications } from "./listing-notifications";

const mocks = vi.hoisted(() => ({
  listingReviews: vi.fn(),
  retiredResources: vi.fn(),
  auth: vi.fn(),
}));
vi.mock("#/lib/api/regions", () => ({
  regionsClient: { listingReviews: mocks.listingReviews, retiredResources: mocks.retiredResources },
}));
vi.mock("#/features/auth/hooks/use-auth-status", () => ({ useAuthStatus: mocks.auth }));
vi.mock("#/features/notifications/storage/notification-db", () => ({
  isNotificationStorageAvailable: () => true,
  listNotificationInboxMessages: async () => [],
}));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ navigate: vi.fn() }),
  Link: ({
    children,
    to,
    params,
    search,
  }: {
    children: ReactNode;
    to: string;
    params: Record<string, string>;
    search?: { review?: boolean };
  }) => (
    <a
      href={
        to.replace(/\$\w+/, Object.values(params)[0] ?? "") + (search?.review ? "?review=true" : "")
      }
    >
      {children}
    </a>
  ),
}));
const address = "0x0000000000000000000000000000000000000001";
const profileAddress = "0x0000000000000000000000000000000000000002";
const base = {
  id: "2",
  kind: "pool",
  name: "A Bhutan Pool",
  address,
  regionName: "Bhutan",
  username: "steward",
  profileAddress,
  submittedAt: "2026-11-30T00:00:00Z",
  decidedAt: null,
  denialReason: null,
};
function Harness() {
  return <ListingNotifications listing={useListingNotifications()} />;
}
function mount(ui = <Harness />) {
  const client = new QueryClient();
  return render(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}
beforeEach(() => {
  mocks.auth.mockReset();
  mocks.listingReviews.mockReset();
  mocks.retiredResources.mockReset();
});

it("loads retired resources only on expansion and keeps restoration links scoped to staff", async () => {
  mocks.auth.mockReturnValue({
    isAuthenticated: true,
    session: { address, role: "REGIONAL_ADMIN" },
  });
  mocks.listingReviews.mockResolvedValue({ reviews: [], next: null });
  mocks.retiredResources
    .mockResolvedValueOnce({
      resources: [{ kind: "catalog", resourceRef: "17", name: "Archived seeds" }],
      next: "catalog:17",
    })
    .mockResolvedValueOnce({
      resources: [{ kind: "post", resourceRef: "21", name: "Archived announcement" }],
      next: null,
    });
  const view = mount();
  const toggle = screen.getByRole("button", { name: "Retired resources" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(mocks.retiredResources).not.toHaveBeenCalled();
  fireEvent.click(toggle);
  expect((await screen.findByRole("link", { name: "Archived seeds" })).getAttribute("href")).toBe(
    "/catalogs/17?review=true",
  );
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  expect(
    (await screen.findByRole("link", { name: "Archived announcement" })).getAttribute("href"),
  ).toBe("/posts/21?review=true");
  expect(mocks.retiredResources).toHaveBeenLastCalledWith("catalog:17", expect.any(AbortSignal));
  mocks.auth.mockReturnValue({ isAuthenticated: true, session: { address, role: "USER" } });
  view.rerender(<Harness />);
  expect(screen.queryByRole("button", { name: "Retired resources" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Archived seeds" })).toBeNull();
  expect(mocks.retiredResources).toHaveBeenCalledTimes(2);
});

it("lets staff retry retirement history without mixing it with review failures", async () => {
  mocks.auth.mockReturnValue({ isAuthenticated: true, session: { address, role: "ADMIN" } });
  mocks.listingReviews.mockResolvedValue({ reviews: [], next: null });
  mocks.retiredResources
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ resources: [], next: null });
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Retired resources" }));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Couldn’t load retired resources.Retry",
  );
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("No retired resources.")).toBeTruthy();
  expect(screen.getByText("No listings need review.")).toBeTruthy();
});

it.each([
  { name: "empty", reviews: [], expected: "No notifications yet." },
  {
    name: "regional decision only",
    reviews: [{ ...base, status: "approved", name: "Older Pool", address: "unknown-pool" }],
    expected: "Older Pool",
  },
])("shows the right mobile inbox state for $name", async ({ reviews, expected }) => {
  mocks.auth.mockReturnValue({
    isAuthenticated: true,
    address,
    session: { address, role: "USER" },
  });
  mocks.listingReviews.mockResolvedValue({ reviews, next: null });
  mount(<NotificationsSection />);
  const notice = await screen.findByText(expected);
  if (reviews.length) {
    expect(screen.queryByText("No notifications yet.")).toBeNull();
    expect(notice.closest("a")).toBeNull();
    expect(notice.closest("p")?.textContent).toContain("was approved");
  }
});

it("shows actionable notices to regional staff and follows Pool and public profile links", async () => {
  mocks.auth.mockReturnValue({
    isAuthenticated: true,
    session: { address, role: "REGIONAL_ADMIN" },
  });
  mocks.listingReviews.mockImplementation((view, before) =>
    view === "queue" && !before
      ? { reviews: [{ ...base, status: "pending" }], next: "2" }
      : view === "queue"
        ? {
            reviews: [
              {
                ...base,
                id: "1",
                name: "Second Pool",
                profileAddress: null,
                regionName: null,
                status: "pending",
              },
            ],
            next: null,
          }
        : { reviews: [], next: null },
  );
  mount();
  expect((await screen.findByRole("link", { name: "A Bhutan Pool" })).getAttribute("href")).toBe(
    `/pools/${address}?review=true`,
  );
  expect(screen.getByRole("link", { name: "steward" }).getAttribute("href")).toBe(
    `/profiles/${profileAddress}`,
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Resource type" }), {
    target: { value: "pool" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  expect(await screen.findByRole("link", { name: "Second Pool" })).toBeTruthy();
  expect(screen.getAllByRole("link", { name: "steward" })).toHaveLength(1);
  fireEvent.change(screen.getByRole("combobox", { name: "Resource type" }), {
    target: { value: "all" },
  });
  expect(screen.getByRole("link", { name: "Second Pool" })).toBeTruthy();
});

it("opens review details for the exact resource kind and can filter the mixed queue", async () => {
  mocks.auth.mockReturnValue({
    isAuthenticated: true,
    session: { address, role: "REGIONAL_ADMIN" },
  });
  const rows = [
    { ...base, id: "1", kind: "voucher", address, name: "A Voucher", status: "pending" },
    { ...base, id: "2", kind: "want", resourceRef: "13", name: "A Want", status: "pending" },
    { ...base, id: "3", kind: "catalog", resourceRef: "13", name: "A Catalog", status: "pending" },
    { ...base, id: "4", kind: "post", resourceRef: "7", name: "A Post", status: "pending" },
  ];
  mocks.listingReviews.mockImplementation((view) => ({
    reviews: view === "queue" ? rows : [],
    next: null,
  }));
  mount();
  expect((await screen.findByRole("link", { name: "A Voucher" })).getAttribute("href")).toBe(
    `/vouchers/${address}?review=true`,
  );
  expect(screen.getByRole("link", { name: "A Want" }).getAttribute("href")).toBe(
    "/wants/13?review=true",
  );
  expect(screen.getByRole("link", { name: "A Catalog" }).getAttribute("href")).toBe(
    "/catalogs/13?review=true",
  );
  expect(screen.getByRole("link", { name: "A Post" }).getAttribute("href")).toBe(
    "/posts/7?review=true",
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Resource type" }), {
    target: { value: "catalog" },
  });
  expect(screen.queryByRole("link", { name: "A Want" })).toBeNull();
  expect(screen.getByRole("link", { name: "A Catalog" })).toBeTruthy();
});

it("shows only owner outcomes to ordinary users, with denial explanations", async () => {
  mocks.auth.mockReturnValue({ isAuthenticated: true, session: { address, role: "USER" } });
  mocks.listingReviews.mockResolvedValue({
    next: null,
    reviews: [
      {
        ...base,
        status: "denied",
        denialReason: "Clarify the terms",
        decidedAt: "2026-12-01T01:00:00Z",
      },
      { ...base, status: "approved", id: "1", name: "Another Pool" },
    ],
  });
  mount();
  expect(await screen.findByText("Clarify the terms")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Another Pool" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Resources" })).toBeNull();
  expect(mocks.listingReviews).toHaveBeenCalledWith("outcomes", undefined, expect.any(AbortSignal));
  expect(mocks.listingReviews).toHaveBeenCalledTimes(1);
});

it("keeps failed feeds separate and allows a retry", async () => {
  mocks.auth.mockReturnValue({ isAuthenticated: true, session: { address, role: "ADMIN" } });
  mocks.listingReviews.mockImplementation(async (view) => {
    if (view === "queue") throw new Error("offline");
    return { reviews: [], next: null };
  });
  mount();
  expect(await screen.findByRole("alert")).toBeTruthy();
  mocks.listingReviews.mockResolvedValue({ reviews: [], next: null });
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(screen.getByText("No listings need review.")).toBeTruthy());
});

it("does not link private creator identities or retain the review queue after sign-out", async () => {
  mocks.auth.mockReturnValue({ isAuthenticated: true, session: { address, role: "SUPERADMIN" } });
  mocks.listingReviews.mockImplementation((view) => ({
    reviews:
      view === "queue"
        ? [{ ...base, username: null, profileAddress: null, status: "pending" }]
        : [],
    next: null,
  }));
  const view = mount();
  expect(await screen.findByText(/Listing creator requested approval/)).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Listing creator" })).toBeNull();
  mocks.auth.mockReturnValue({ isAuthenticated: false });
  view.rerender(<Harness />);
  expect(screen.queryByRole("heading", { name: "Resources" })).toBeNull();
  expect(screen.queryByRole("link", { name: "A Bhutan Pool" })).toBeNull();
  expect(mocks.listingReviews).toHaveBeenCalledTimes(2);
});

it("labels edit requests and outcomes separately from first listings", async () => {
  mocks.auth.mockReturnValue({ isAuthenticated: true, session: { address, role: "ADMIN" } });
  mocks.listingReviews.mockImplementation((view) => ({
    next: null,
    reviews:
      view === "queue"
        ? [
            { ...base, action: "edit", status: "pending" },
            {
              ...base,
              id: "6",
              action: "edit",
              status: "pending",
              regionName: null,
              name: "Another proposal",
            },
          ]
        : [
            { ...base, id: "5", action: "edit", status: "approved", name: "Approved changes" },
            {
              ...base,
              id: "4",
              action: "edit",
              status: "denied",
              name: "Denied changes",
              denialReason: "Clarify the pin",
            },
          ],
  }));
  mount();
  expect(
    (await screen.findByRole("link", { name: "A Bhutan Pool" })).closest("p")?.textContent,
  ).toContain("proposed changes to ");
  expect(
    screen.getByRole("link", { name: "Another proposal" }).closest("p")?.textContent,
  ).toContain("proposed changes to ");
  expect(
    (await screen.findByRole("link", { name: "Approved changes" })).closest("p")?.textContent,
  ).toContain("were approved");
  expect(screen.getByRole("link", { name: "Denied changes" }).closest("p")?.textContent).toContain(
    "were denied",
  );
  expect(screen.getByText("Clarify the pin")).toBeTruthy();
});
