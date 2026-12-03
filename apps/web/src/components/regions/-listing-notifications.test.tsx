import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { NotificationsSection } from "#/components/messaging/notifications-section";
import { ListingNotifications, useListingNotifications } from "./listing-notifications";

const mocks = vi.hoisted(() => ({ listingReviews: vi.fn(), auth: vi.fn() }));
vi.mock("#/lib/api/regions", () => ({ regionsClient: { listingReviews: mocks.listingReviews } }));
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
  }: {
    children: ReactNode;
    to: string;
    params: Record<string, string>;
  }) => <a href={to.replace(/\$\w+/, Object.values(params)[0] ?? "")}>{children}</a>,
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
    `/pools/${address}`,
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
