import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { ListingReviewQueue } from "./listing-review-queue";

const api = vi.hoisted(() => ({
  listingReviews: vi.fn(),
  poolListingReview: vi.fn(),
  decidePoolListing: vi.fn(),
  resourceListing: vi.fn(),
  decideResourceListing: vi.fn(),
}));
const session = vi.hoisted(() => vi.fn());
vi.mock("#/lib/api", () => ({ clcApi: { regions: api } }));
vi.mock("#/features/auth/admin-session", () => ({ useAdminSession: session }));
vi.mock("#/components/ui/location-map.lazy", () => ({
  LocationMap: ({ lat, lng }: { lat: number; lng: number }) => (
    <div data-testid="admin-review-map">
      {lat}/{lng}
    </div>
  ),
}));
import { Route } from "#/routes/_shell/resources";

const ResourcesPage = Route.options.component!;

const address = "0x0000000000000000000000000000000000000001";
const review = {
  id: "4",
  kind: "pool",
  address,
  name: "Bhutan Pool",
  regionName: "Bhutan",
  username: "steward",
};
const detail = {
  review,
  canDecide: true,
  selfReview: false,
  pool: { description: "A market Pool", terms: "Local terms", locationName: "Thimphu" },
};
function mount(page = <ListingReviewQueue viewer={address} />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

beforeEach(() => {
  session.mockReset().mockReturnValue({ status: "authenticated", operator: { address } });
  api.listingReviews.mockReset().mockResolvedValue({ reviews: [review], next: null });
  api.poolListingReview.mockReset().mockResolvedValue(detail);
  api.decidePoolListing.mockReset();
  api.resourceListing.mockReset();
  api.decideResourceListing.mockReset();
});

it("filters and compares the exact version of a Catalog edit and keeps Pool IDs separate", async () => {
  const catalog = {
    ...review,
    id: "17",
    kind: "catalog",
    address: "4",
    resourceRef: "4",
    name: "Seed Catalog",
    action: "edit",
  };
  api.listingReviews.mockResolvedValue({ reviews: [review, catalog], next: null });
  api.resourceListing.mockResolvedValue({
    review: catalog,
    canDecide: true,
    selfReview: true,
    published: { name: "Old Catalog", geoLat: 28, geoLng: 90, memberRefs: ["28"] },
    proposed: {
      name: "Seed Catalog",
      geoLat: 27,
      geoLng: 89,
      memberRefs: ["28", "33"],
      imageUrl: "https://example.test/catalog.png",
    },
  });
  api.decideResourceListing.mockImplementation(async () => {
    api.listingReviews.mockResolvedValue({ reviews: [review], next: null });
    return { resourceRef: "4" };
  });
  mount();
  await screen.findByText("Seed Catalog");
  fireEvent.change(screen.getByRole("combobox", { name: "Resource type" }), {
    target: { value: "catalog" },
  });
  expect(screen.queryByText("Bhutan Pool")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Review listing" }));
  expect(await screen.findByText("Old Catalog")).toBeTruthy();
  expect(screen.getByText('["28","33"]')).toBeTruthy();
  expect(screen.getByRole("img", { name: "Logo" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Show map pins" }));
  expect(screen.getAllByTestId("admin-review-map").map((map) => map.textContent)).toEqual([
    "28/90",
    "27/89",
  ]);
  expect(api.poolListingReview).not.toHaveBeenCalled();
  expect(api.resourceListing).toHaveBeenCalledWith("catalog", "4", expect.any(AbortSignal));
  expect(screen.getByRole("button", { name: "Confirm approval" })).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
  await waitFor(() =>
    expect(api.decideResourceListing).toHaveBeenCalledWith("catalog", "4", {
      version: "17",
      status: "approved",
      reason: undefined,
      confirmSelfReview: true,
    }),
  );
});

it("distinguishes a voucher's existing minimum from newly proposed terms during review", async () => {
  const minimum = "https://docs.cosmolocal.credit/governance/voucher-terms/v1/";
  const voucher = {
    ...review,
    kind: "voucher",
    name: "Rice voucher",
    action: "edit",
    resourceRef: address,
  };
  api.listingReviews.mockResolvedValue({ reviews: [voucher], next: null });
  api.resourceListing.mockResolvedValue({
    review: voucher,
    canDecide: true,
    selfReview: false,
    published: { name: voucher.name, terms: minimum },
    proposed: { name: voucher.name, terms: "Collect at the mill." },
  });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Review listing" }));
  expect(
    (
      await screen.findByRole("link", { name: "Minimum Voucher Terms and Conditions" })
    ).getAttribute("href"),
  ).toBe(minimum);
  expect(screen.getByText("Additional terms")).toBeTruthy();
  expect(screen.queryByText(minimum)).toBeNull();
  expect(screen.getByText("None")).toBeTruthy();
  expect(screen.getByText("Collect at the mill.")).toBeTruthy();
});

it("shows the minimum once when a proposed pool edit removes the additional terms", async () => {
  const minimum = "https://docs.cosmolocal.credit/governance/pool-terms/v1/";
  const edit = { ...review, action: "edit" };
  api.listingReviews.mockResolvedValue({ reviews: [edit], next: null });
  api.poolListingReview.mockResolvedValue({
    ...detail,
    review: edit,
    proposed: { ...detail.pool, terms: minimum },
  });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Review listing" }));
  expect(
    (await screen.findByRole("link", { name: "Minimum Pool Terms and Conditions" })).getAttribute(
      "href",
    ),
  ).toBe(minimum);
  expect(screen.getByText("Additional terms")).toBeTruthy();
  expect(screen.getByText("Local terms")).toBeTruthy();
  expect(screen.queryByText(minimum)).toBeNull();
  expect(screen.getByText("—")).toBeTruthy();
});

it("reviews a new Want with the submitted details and a reasoned denial", async () => {
  const want = {
    ...review,
    id: "21",
    kind: "want",
    address: "42",
    resourceRef: "42",
    name: "Bhutan planting request",
    action: "newListing",
  };
  api.listingReviews.mockResolvedValue({ reviews: [want], next: null });
  api.resourceListing.mockResolvedValue({
    review: want,
    canDecide: true,
    selfReview: false,
    published: { name: "Planting request", description: "Four seedlings", imageUrl: null },
    proposed: null,
  });
  api.decideResourceListing.mockImplementation(async () => {
    api.listingReviews.mockResolvedValue({ reviews: [], next: null });
    return { resourceRef: "42" };
  });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Review listing" }));
  expect(await screen.findByText("Four seedlings")).toBeTruthy();
  expect(screen.queryByText("Published", { exact: true })).toBeNull();
  expect(screen.queryByRole("button", { name: "Show map pins" })).toBeNull();
  fireEvent.change(screen.getByRole("combobox", { name: "Decision" }), {
    target: { value: "denied" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: /reason/i }), {
    target: { value: " Clarify the pickup instructions. " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirm denial" }));
  await waitFor(() =>
    expect(api.decideResourceListing).toHaveBeenCalledExactlyOnceWith("want", "42", {
      version: "21",
      status: "denied",
      reason: "Clarify the pickup instructions.",
      confirmSelfReview: false,
    }),
  );
  await waitFor(() => expect(screen.queryByText("Bhutan planting request")).toBeNull());
});

it("filters the queue and records a reason with the versioned denial", async () => {
  api.decidePoolListing.mockImplementation(async () => {
    api.listingReviews.mockResolvedValue({ reviews: [], next: null });
    return { address };
  });
  mount();
  await screen.findByText("Bhutan Pool");
  fireEvent.change(screen.getByRole("combobox", { name: "Resource type" }), {
    target: { value: "pool" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Review listing" }));
  expect(await screen.findByText("Thimphu")).toBeTruthy();
  expect(screen.getByText("A market Pool")).toBeTruthy();
  expect(screen.getByText("Local terms")).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox", { name: "Decision" }), {
    target: { value: "denied" },
  });
  const denial = screen.getByRole("button", { name: "Confirm denial" }) as HTMLButtonElement;
  expect(denial.disabled).toBe(true);
  fireEvent.submit(denial.form!);
  expect(api.decidePoolListing).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox", { name: "Reason for denial" }), {
    target: { value: " More detail " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirm denial" }));
  await waitFor(() =>
    expect(api.decidePoolListing).toHaveBeenCalledWith(address, {
      version: "4",
      status: "denied",
      reason: "More detail",
      confirmSelfReview: false,
    }),
  );
  expect(await screen.findByText("No listings need review.")).toBeTruthy();
});

it("keeps self-review unsubmitted until confirmed and refreshes a rejected decision", async () => {
  api.poolListingReview.mockResolvedValue({
    ...detail,
    pool: { ...detail.pool, description: null },
    selfReview: true,
  });
  api.decidePoolListing.mockRejectedValue(new Error("Review changed"));
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Review listing" }));
  const button = await screen.findByRole("button", { name: "Confirm approval" });
  expect(screen.getByText("Thimphu")).toBeTruthy();
  expect(screen.getByText("Local terms")).toBeTruthy();
  expect(button).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(button);
  expect((await screen.findByRole("alert")).textContent).toContain("Review changed");
  fireEvent.click(screen.getByRole("button", { name: "Refresh review" }));
  await waitFor(() => expect(api.poolListingReview).toHaveBeenCalledTimes(2));
  fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("combobox", { name: "Decision" })).toBeNull();
});

it("recovers the queue and never decides a review that changed after it was selected", async () => {
  api.listingReviews.mockRejectedValueOnce(new Error("offline"));
  api.poolListingReview.mockResolvedValueOnce({ ...detail, review: { ...review, id: "5" } });
  mount();
  expect((await screen.findByRole("alert")).textContent).toContain("offline");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  fireEvent.click(await screen.findByRole("button", { name: "Review listing" }));
  expect(await screen.findByText("This listing no longer needs your review.")).toBeTruthy();
  expect(api.decidePoolListing).not.toHaveBeenCalled();
});

it("opens the global route, pages to older work, and withholds detail without current authority", async () => {
  api.listingReviews.mockResolvedValueOnce({ reviews: [review], next: "4" }).mockResolvedValueOnce({
    reviews: [
      {
        ...review,
        id: "3",
        address: "0x0000000000000000000000000000000000000002",
        name: "Second Pool",
      },
    ],
    next: null,
  });
  api.poolListingReview
    .mockRejectedValueOnce(new Error("Not found"))
    .mockResolvedValue({ ...detail, canDecide: false });
  mount(<ResourcesPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
  expect(await screen.findByText("Second Pool")).toBeTruthy();
  expect(api.listingReviews).toHaveBeenLastCalledWith("queue", "4", expect.any(AbortSignal));
  fireEvent.click(screen.getAllByRole("button", { name: "Review listing" })[0]!);
  expect((await screen.findByRole("alert")).textContent).toContain("Not found");
  expect(screen.queryByText("A market Pool")).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Retry" })));
  expect(await screen.findByText("This listing no longer needs your review.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Confirm approval" })).toBeNull();
});

it("does not load the global queue while the console role is unresolved", () => {
  session.mockReturnValue({ status: "loading" });
  mount(<ResourcesPage />);
  expect(screen.queryByRole("heading", { name: "Resources" })).toBeNull();
  expect(api.listingReviews).not.toHaveBeenCalled();
});

it("compares a proposed edit and approves the selected version", async () => {
  const edit = { ...review, action: "edit" };
  api.listingReviews.mockResolvedValue({ reviews: [edit], next: null });
  api.poolListingReview.mockResolvedValue({
    ...detail,
    review: edit,
    pool: { ...detail.pool, geoLat: 28, geoLng: 90 },
    proposed: {
      ...detail.pool,
      locationName: "New site",
      name: "New name",
      geoLat: 27,
      geoLng: 89,
      imageUrl: "https://example.test/logo.png",
    },
  });
  api.decidePoolListing.mockImplementation(async () => {
    api.listingReviews.mockResolvedValue({ reviews: [], next: null });
    return { address };
  });
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Review listing" }));
  expect(
    await screen.findByText(
      "The current listing remains published while these changes are reviewed.",
    ),
  ).toBeTruthy();
  expect(screen.getByText(/Listing edit · Bhutan/)).toBeTruthy();
  expect(screen.getByText("27, 89")).toBeTruthy();
  expect(screen.getByRole("img", { name: "Logo" }).getAttribute("src")).toContain("logo.png");
  expect(screen.getByText("New name")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Compare map pins" }));
  expect(screen.getAllByTestId("admin-review-map").map((map) => map.textContent)).toEqual([
    "28/90",
    "27/89",
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Hide map pins" }));
  expect(screen.queryByTestId("admin-review-map")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
  await waitFor(() =>
    expect(api.decidePoolListing).toHaveBeenCalledWith(address, {
      version: "4",
      status: "approved",
      reason: undefined,
      confirmSelfReview: false,
    }),
  );
});

it("approves a text-only edit without requiring a map or a denial reason", async () => {
  const edit = { ...review, action: "edit", regionName: null, username: null };
  const published = { ...detail.pool, geoLat: null, geoLng: null };
  api.listingReviews
    .mockResolvedValueOnce({ reviews: [edit], next: null })
    .mockResolvedValue({ reviews: [], next: null });
  api.poolListingReview.mockResolvedValue({
    ...detail,
    review: edit,
    pool: published,
    proposed: { ...published, description: "Revised information" },
  });
  let finishDecision!: (decision: { address: string }) => void;
  api.decidePoolListing.mockReturnValueOnce(
    new Promise<{ address: string }>((resolve) => {
      finishDecision = resolve;
    }),
  );
  mount();
  expect(await screen.findByText(/Global review · Listing creator/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Review listing" }));
  expect(await screen.findByText("Revised information")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Compare map pins" })).toBeNull();

  const choice = screen.getByRole("combobox", { name: "Decision" });
  fireEvent.change(choice, { target: { value: "denied" } });
  fireEvent.change(choice, { target: { value: "approved" } });
  expect(screen.queryByRole("textbox", { name: "Reason for denial" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
  const saving = await screen.findByRole<HTMLButtonElement>("button", { name: "Saving…" });
  expect(saving.disabled).toBe(true);
  fireEvent.submit(saving.form!);
  expect(api.decidePoolListing).toHaveBeenCalledExactlyOnceWith(address, {
    version: "4",
    status: "approved",
    reason: undefined,
    confirmSelfReview: false,
  });
  await act(async () => finishDecision({ address }));
  expect(await screen.findByText("No listings need review.")).toBeTruthy();
});
