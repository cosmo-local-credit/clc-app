import { BackendApiError } from "@clc/api/client/errors";
import { marketMapKeys } from "@clc/api/features/market-map/queries";
import { listingReviewKeys } from "@clc/api/features/regions/queries";
import type { ResourceListingDetail } from "@clc/core/features/regions/logic";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ResourceListingPanel, ResourceListingUnavailable } from "./resource-listing-panel";
import { ResourceListingRoute } from "./resource-listing-route";

const api = vi.hoisted(() => ({
  resourceListing: vi.fn(),
  decideResourceListing: vi.fn(),
  retireResourceListing: vi.fn(),
  restoreResourceListing: vi.fn(),
  discardResourceListing: vi.fn(),
  resubmitResourceListing: vi.fn(),
}));
const auth = vi.hoisted(() => ({ role: "REGIONAL_ADMIN", address: "0xabc" }));
const retirement = vi.hoisted(() => ({ preview: vi.fn() }));
vi.mock("#/lib/api/regions", () => ({ regionsClient: api }));
vi.mock("#/lib/api/retirement", () => ({ retirementClient: retirement }));
vi.mock("#/features/auth/hooks/use-auth-status", () => ({
  useAuthStatus: () => ({ isAuthenticated: Boolean(auth.address), session: auth }),
}));
vi.mock("#/components/auth/authenticated-route", () => ({
  AuthenticatedRoute: ({ children }: { children: ReactNode }) =>
    auth.address ? children : <p>Sign in</p>,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

const comparison = {
  id: "8",
  kind: "catalog",
  action: "edit",
  chainId: 100,
  address: "12",
  name: "Bhutan catalog",
  status: "pending",
  regionName: "Bhutan",
  submittedAt: "2026-12-03T00:00:00Z",
  decidedAt: null,
  denialReason: null,
  username: "tashi",
  profileAddress: null,
} as const;

const detail: ResourceListingDetail = {
  name: comparison.name,
  review: comparison,
  published: { name: "Original", description: "No change", geoLat: 27.4, geoLng: 89.4 },
  proposed: {
    name: "Updated",
    description: "No change",
    geoLat: 27.5,
    geoLng: 89.5,
    imageUrl: "https://example.test/photo.png",
  },
  canEdit: true,
  canDecide: true,
  canRetire: true,
  canRestore: false,
  selfReview: false,
  canDiscard: true,
  canResubmit: false,
  preview: null,
};

function mount({
  review,
  unavailable = false,
  kind = "catalog",
  resourceRef = "12",
}: {
  review?: true;
  unavailable?: boolean;
  kind?: "catalog" | "voucher" | "pool";
  resourceRef?: string;
} = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = () => (
    <QueryClientProvider client={client}>
      <ResourceListingRoute kind={kind} resourceRef={resourceRef} review={review}>
        {unavailable ? (
          <ResourceListingUnavailable kind={kind} resourceRef={resourceRef}>
            <p>Public resource not found</p>
          </ResourceListingUnavailable>
        ) : (
          <>
            <p>Public resource</p>
            <ResourceListingPanel kind={kind} resourceRef={resourceRef} />
          </>
        )}
      </ResourceListingRoute>
    </QueryClientProvider>
  );
  const screen = render(page());
  return { client, rerender: () => screen.rerender(page()) };
}

describe("staff listing management and protected review links", () => {
  beforeEach(() => {
    auth.role = "REGIONAL_ADMIN";
    auth.address = "0xabc";
    api.resourceListing.mockReset().mockResolvedValue(detail);
    api.decideResourceListing.mockReset().mockResolvedValue({});
    api.retireResourceListing.mockReset().mockResolvedValue({});
    api.restoreResourceListing.mockReset().mockResolvedValue({});
    api.discardResourceListing.mockReset().mockResolvedValue({});
    api.resubmitResourceListing.mockReset().mockResolvedValue({});
    retirement.preview.mockReset();
  });

  it("does not query staff capabilities on an ordinary public detail view", () => {
    auth.role = "USER";
    mount();
    expect(screen.getByText("Public resource")).toBeTruthy();
    expect(api.resourceListing).not.toHaveBeenCalled();
    expect(screen.queryByText("Retire listing")).toBeNull();
  });

  it("shows both versions on a protected deep link, even without the public page", async () => {
    mount({ review: true });
    expect(await screen.findByRole("heading", { name: "Bhutan catalog" })).toBeTruthy();
    expect(screen.queryByText("Public resource")).toBeNull();
    expect(screen.getByText("Original")).toBeTruthy();
    expect(screen.getByText("Updated")).toBeTruthy();
    expect(screen.queryByText("No change")).toBeNull();
    expect(screen.getByText("27.5, 89.5")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Edit details" })).toBeNull();
  });

  it("offers Edit again after the protected review discards an existing non-Pool draft", async () => {
    api.discardResourceListing.mockImplementation(async () => {
      api.resourceListing.mockResolvedValue({
        ...detail,
        review: null,
        proposed: null,
        canDecide: false,
        canDiscard: false,
      });
    });
    mount({ review: true });
    expect(await screen.findByRole("heading", { name: "Bhutan catalog" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Edit details" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Discard proposed changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm discard" }));
    expect(await screen.findByRole("link", { name: "Edit details" })).toBeTruthy();
    expect(api.discardResourceListing).toHaveBeenCalledExactlyOnceWith("catalog", "12", "8");
  });

  it("keeps the Editor for a pending first listing on the protected 404 fallback", async () => {
    api.resourceListing.mockResolvedValue({
      ...detail,
      published: null,
      review: { ...comparison, action: "newListing" },
    });
    mount({ unavailable: true });
    expect(await screen.findByRole("link", { name: "Edit details" })).toBeTruthy();
    expect(screen.queryByText("Public resource not found")).toBeNull();
  });

  it("hides a dead-end Edit action for a denied edit on the protected 404 fallback", async () => {
    api.resourceListing.mockResolvedValue({
      ...detail,
      review: { ...comparison, status: "denied" },
    });
    mount({ unavailable: true });
    expect(await screen.findByRole("heading", { name: "Bhutan catalog" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Edit details" })).toBeNull();
    expect(screen.getByRole("button", { name: "Discard proposed changes" })).toBeTruthy();
  });

  it("retains Edit on an existing Pool draft with versioned editing", async () => {
    mount({
      review: true,
      kind: "pool",
      resourceRef: "0x0000000000000000000000000000000000000001",
    });
    expect(await screen.findByRole("link", { name: "Edit details" })).toBeTruthy();
  });

  it("confirms an exact version and refreshes public discovery on approval", async () => {
    api.resourceListing.mockResolvedValue({ ...detail, selfReview: true });
    const { client } = mount();
    const invalidations = vi.spyOn(client, "invalidateQueries");
    fireEvent.click(await screen.findByRole("button", { name: "Approve changes" }));
    const confirm = screen.getByRole("button", { name: "Confirm approval" });
    expect(confirm).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Confirm approval of my own listing" }));
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(api.decideResourceListing).toHaveBeenCalledWith("catalog", "12", {
        version: "8",
        status: "approved",
        confirmSelfReview: true,
        reason: undefined,
      }),
    );
    await waitFor(() =>
      expect(invalidations).toHaveBeenCalledWith({ queryKey: marketMapKeys.all }),
    );
  });

  it("requires a reason for denial and closes the stale form after a changed version", async () => {
    api.decideResourceListing.mockRejectedValue(new BackendApiError(409, "Review changed"));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Deny changes" }));
    expect(screen.getByRole("button", { name: "Confirm denial" })).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByRole("textbox", { name: "Reason for denial" }), {
      target: { value: " Needs an updated pin. " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm denial" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(api.decideResourceListing).toHaveBeenCalledWith("catalog", "12", {
      version: "8",
      status: "denied",
      confirmSelfReview: false,
      reason: "Needs an updated pin.",
    });
    api.resourceListing.mockResolvedValue({ ...detail, review: { ...comparison, id: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Refresh review" }));
    expect(await screen.findByRole("button", { name: "Deny changes" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirm denial" })).toBeNull();
  });

  it("removes private data after an assignment is revoked or a different wallet opens the URL", async () => {
    const view = mount({ review: true });
    expect(await screen.findByText("Updated")).toBeTruthy();
    api.resourceListing.mockRejectedValue(new BackendApiError(404, "Not Found"));
    await act(async () => {
      await view.client.invalidateQueries({ queryKey: listingReviewKeys.all });
    });
    await waitFor(() => expect(screen.queryByText("Updated")).toBeNull());
    expect(screen.queryByText("Approve changes")).toBeNull();
    auth.address = "0xdef";
    view.rerender();
    expect(screen.queryByText("Updated")).toBeNull();
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("requires acknowledging on-chain funds before retiring and exposes restore afterward", async () => {
    const resourceRef = "0x0000000000000000000000000000000000000001";
    api.resourceListing.mockResolvedValue({ ...detail, review: null });
    retirement.preview.mockResolvedValue({
      resourceType: "voucher",
      active: true,
      ownerAddress: resourceRef,
      blockNumber: "48820",
      decimals: 2,
      amountOutsideOwnerRaw: "402",
      symbol: "WLLS",
      positiveTokenCount: null,
      hasPositiveBalances: true,
    });
    api.retireResourceListing.mockImplementation(async () => {
      api.resourceListing.mockResolvedValue({
        ...detail,
        review: null,
        canRetire: false,
        canRestore: true,
      });
    });
    mount({ kind: "voucher", resourceRef });
    fireEvent.click(await screen.findByRole("button", { name: "Retire listing" }));
    const confirm = screen.getByRole("button", { name: "Confirm" });
    fireEvent.change(screen.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Owner requested retirement" },
    });
    expect(confirm).toHaveProperty("disabled", true);
    expect(await screen.findByText("4.02 WLLS")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "I understand that any remaining funds stay on chain.",
      }),
    );
    fireEvent.click(confirm);
    expect(await screen.findByRole("button", { name: "Restore listing" })).toBeTruthy();
    expect(api.retireResourceListing).toHaveBeenCalledWith("voucher", resourceRef, {
      reason: "Owner requested retirement",
      acknowledgeBalances: true,
    });
  });

  it("restores a Voucher with a replacement symbol when the original cannot be reclaimed", async () => {
    const resourceRef = "0x0000000000000000000000000000000000000001";
    api.resourceListing.mockResolvedValue({
      ...detail,
      review: null,
      canRetire: false,
      canRestore: true,
    });
    api.restoreResourceListing.mockRejectedValueOnce(
      new BackendApiError(409, "A display symbol is required to restore this voucher", undefined, {
        result: { field: "displaySymbol" },
      }),
    );
    const { client } = mount({ kind: "voucher", resourceRef, review: true });
    const invalidations = vi.spyOn(client, "invalidateQueries");
    fireEvent.click(await screen.findByRole("button", { name: "Restore listing" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Restoring after review" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    const symbol = await screen.findByRole("textbox", {
      name: "Choose a different voucher symbol",
    });
    expect(screen.getByRole("button", { name: "Confirm" })).toHaveProperty("disabled", true);
    fireEvent.change(symbol, { target: { value: "new1" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() =>
      expect(api.restoreResourceListing).toHaveBeenNthCalledWith(2, "voucher", resourceRef, {
        reason: "Restoring after review",
        displaySymbol: "NEW1",
      }),
    );
    expect(invalidations).toHaveBeenCalledWith({ queryKey: marketMapKeys.all });
  });

  it("resubmits the denied first listing with its current policy and review versions", async () => {
    auth.role = "USER";
    api.resourceListing.mockResolvedValue({
      ...detail,
      review: { ...comparison, action: "newListing", status: "denied" },
      published: null,
      canDecide: false,
      canRetire: false,
      canDiscard: false,
      canResubmit: true,
      preview: { policy: "requiresApproval", policyVersion: "reviewed-policy" },
    });
    mount({ review: true });
    expect(screen.queryByRole("button", { name: "Approve listing" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Resubmit for approval" }));
    await waitFor(() =>
      expect(api.resubmitResourceListing).toHaveBeenCalledWith(
        "catalog",
        "12",
        "8",
        "reviewed-policy",
      ),
    );
  });

  it("discards only the selected edit version after confirmation and keeps the published data", async () => {
    api.resourceListing.mockResolvedValue({
      ...detail,
      proposed: {
        ...detail.proposed,
        members: [{ name: "Voucher to add", address: "0x345", kind: "voucher" }],
      },
    });
    mount({ review: true });
    expect(await screen.findByText("Voucher to add")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard proposed changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.discardResourceListing).not.toHaveBeenCalled();
    expect(screen.getByText("Original")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard proposed changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm discard" }));
    await waitFor(() =>
      expect(api.discardResourceListing).toHaveBeenCalledWith("catalog", "12", "8"),
    );
    expect(screen.getByText("Original")).toBeTruthy();
  });
});
