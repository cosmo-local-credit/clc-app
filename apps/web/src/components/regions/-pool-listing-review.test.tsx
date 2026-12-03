import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { PoolListingReview } from "./pool-listing-review";
import { listingReviewKeys } from "@clc/api/features/regions/queries";

const api = vi.hoisted(() => ({
  poolListingReview: vi.fn(),
  decidePoolListing: vi.fn(),
  resubmitPoolListing: vi.fn(),
  discardPoolListingEdit: vi.fn(),
}));
vi.mock("#/lib/api/regions", () => ({ regionsClient: api }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

vi.mock("#/components/ui/location-map.lazy", () => ({
  LocationMap: ({ lat, lng }: { lat: number; lng: number }) => (
    <div data-testid="review-map">
      {lat}/{lng}
    </div>
  ),
}));

const address = "0x0000000000000000000000000000000000000001";
const detail = {
  review: { id: "3", status: "pending", regionName: "Bhutan", denialReason: null },
  canDecide: true,
  canResubmit: false,
  selfReview: false,
  preview: null,
};

function mount(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return render(
    <QueryClientProvider client={client}>
      <PoolListingReview address={address} viewer={address} />
    </QueryClientProvider>,
  );
}

describe("protected Pool listing review", () => {
  beforeEach(() => {
    api.poolListingReview.mockReset().mockResolvedValue(detail);
    api.decidePoolListing.mockReset().mockResolvedValue({ address });
    api.resubmitPoolListing.mockReset().mockResolvedValue({ address });
    api.discardPoolListingEdit.mockReset().mockResolvedValue({ address });
  });

  it("requires explicit confirmation for self-approval and sends the displayed version", async () => {
    api.poolListingReview.mockResolvedValue({ ...detail, selfReview: true });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Approve listing" }));
    const submit = screen.getByRole("button", { name: "Confirm approval" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.submit(submit.form!);
    expect(api.decidePoolListing).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Confirm approval of my own listing" }));
    fireEvent.click(submit);
    await waitFor(() =>
      expect(api.decidePoolListing).toHaveBeenCalledWith(address, {
        version: "3",
        status: "approved",
        reason: undefined,
        confirmSelfReview: true,
      }),
    );
  });

  it("can cancel, explain a denial, and retry a stale review", async () => {
    api.decidePoolListing.mockRejectedValueOnce(new Error("stale"));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Approve listing" }));
    expect(screen.getByText("Approve this Pool’s listing?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Deny listing" }));
    const submit = screen.getByRole("button", { name: "Confirm denial" });
    expect(submit).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByRole("textbox", { name: "Reason for denial" }), {
      target: { value: " Clarify the terms " },
    });
    fireEvent.click(submit);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(api.decidePoolListing).toHaveBeenCalledWith(address, {
      version: "3",
      status: "denied",
      reason: "Clarify the terms",
      confirmSelfReview: false,
    });
    fireEvent.click(screen.getByRole("button", { name: "Refresh review" }));
    await waitFor(() => expect(api.poolListingReview).toHaveBeenCalledTimes(2));
  });

  it("shows an owner the denial reason and resubmits without deploying again", async () => {
    api.poolListingReview.mockResolvedValue({
      ...detail,
      canDecide: false,
      canResubmit: true,
      review: { ...detail.review, status: "denied", denialReason: "Clarify the terms" },
      preview: { policyVersion: "latest" },
    });
    mount();
    expect(await screen.findByText("Clarify the terms")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve listing" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Resubmit for approval" }));
    await waitFor(() =>
      expect(api.resubmitPoolListing).toHaveBeenCalledWith(address, "3", "latest"),
    );
  });

  it("stops showing decision actions when access cannot be verified", async () => {
    api.poolListingReview.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValueOnce({
      ...detail,
      canDecide: false,
      review: { ...detail.review, status: "approved", regionName: null },
    });
    mount();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve listing" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Listing approved")).toBeTruthy();
  });

  it("does not reuse a confirmation when the listing version changes during refresh", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mount(client);
    fireEvent.click(await screen.findByRole("button", { name: "Approve listing" }));
    let respond!: (value: typeof detail) => void;
    api.poolListingReview.mockImplementationOnce(
      () =>
        new Promise<typeof detail>((resolve) => {
          respond = resolve;
        }),
    );
    act(() => {
      void client.invalidateQueries({ queryKey: listingReviewKeys.all });
    });
    expect(await screen.findByText("Checking listing review…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirm approval" })).toBeNull();
    await act(async () => respond({ ...detail, review: { ...detail.review, id: "4" } }));
    fireEvent.click(await screen.findByRole("button", { name: "Approve listing" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    await waitFor(() =>
      expect(api.decidePoolListing).toHaveBeenCalledWith(
        address,
        expect.objectContaining({ version: "4" }),
      ),
    );
  });
  it("compares a proposal with the live record and explicitly discards its version", async () => {
    api.poolListingReview.mockResolvedValue({
      ...detail,
      canDiscard: true,
      pool: { name: "Live listing", geoLat: 27, geoLng: 89, tags: [] },
      proposed: {
        name: "Proposed name",
        description: null,
        terms: null,
        unitOfAccount: null,
        locationName: null,
        geoLat: 27.5,
        geoLng: 89.5,
        imageUrl: "https://example.test/logo.webp",
        bannerUrl: null,
        tags: ["Food"],
      },
      review: { ...detail.review, action: "edit" },
    });
    mount();
    expect(await screen.findByText("Listing changes awaiting approval")).toBeTruthy();
    expect(
      screen.getByText("The current Pool listing stays visible and available for swaps."),
    ).toBeTruthy();
    expect(screen.getByText("Live listing")).toBeTruthy();
    expect(screen.getByText("Proposed name")).toBeTruthy();
    expect(screen.getByText("27.5, 89.5")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Logo" }).getAttribute("src")).toContain("logo.webp");
    expect(screen.queryByTestId("review-map")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Compare map pins" }));
    expect(screen.getAllByTestId("review-map").map((m) => m.textContent)).toEqual([
      "27/89",
      "27.5/89.5",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Hide map pins" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
    expect(screen.getByText("Publish these Pool listing changes?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard proposed changes" }));
    expect(api.discardPoolListingEdit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard proposed changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm discard" }));
    await waitFor(() => expect(api.discardPoolListingEdit).toHaveBeenCalledWith(address, "3"));
  });

  it("identifies a denied edit without suggesting the public listing was denied", async () => {
    const live = { name: "Live Pool", geoLat: 27, geoLng: 89 };
    api.poolListingReview.mockResolvedValue({
      ...detail,
      canDecide: false,
      canDiscard: true,
      pool: live,
      proposed: { ...live, name: "Proposed Pool" },
      review: {
        ...detail.review,
        action: "edit",
        denialReason: "Try a different location",
        status: "denied",
      },
    });
    mount();
    expect(await screen.findByText("Listing changes denied")).toBeTruthy();
    expect(screen.getByText("Try a different location")).toBeTruthy();
    expect(screen.getByText("Proposed Pool")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Compare map pins" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Resubmit for approval" })).toBeNull();
  });
});
