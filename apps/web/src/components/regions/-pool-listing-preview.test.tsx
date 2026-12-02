import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vite-plus/test";

import { PoolListingPreviewNotice, usePoolListingPreview } from "./pool-listing-preview";

const { previewPoolListing } = vi.hoisted(() => ({ previewPoolListing: vi.fn() }));
vi.mock("#/lib/api/regions", () => ({ regionsClient: { previewPoolListing } }));

function Harness({ lat, edit = false }: { lat?: number; edit?: boolean }) {
  const listing = usePoolListingPreview(
    "0xABC",
    lat === undefined ? undefined : { lat, lng: 89.6 },
    true,
  );
  return (
    <>
      <PoolListingPreviewNotice listing={listing} edit={edit} />
      <button type="button" disabled={!listing.ready}>
        Confirm
      </button>
    </>
  );
}

beforeEach(() => previewPoolListing.mockReset());

it("only previews a chosen pin and waits for the authoritative requirement", async () => {
  previewPoolListing.mockResolvedValue({
    policy: "requiresApproval",
    regionName: "Bhutan",
    policyVersion: "1",
  });
  const client = new QueryClient();
  const view = (lat?: number) => (
    <QueryClientProvider client={client}>
      <Harness lat={lat} />
    </QueryClientProvider>
  );
  const mounted = render(view());
  expect(previewPoolListing).not.toHaveBeenCalled();
  mounted.rerender(view(27.5));
  expect(screen.getByRole("button", { name: "Confirm" })).toHaveProperty("disabled", true);
  expect(
    await screen.findByText("This Pool needs approval under the regional rules for Bhutan."),
  ).toBeTruthy();
  expect(previewPoolListing).toHaveBeenCalledWith(27.5, 89.6, expect.any(AbortSignal));
  expect(screen.getByRole("button", { name: "Confirm" })).toHaveProperty("disabled", false);
  previewPoolListing.mockResolvedValueOnce({ policy: "automatic", policyVersion: "2" });
  mounted.rerender(view(29.5));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Confirm" })).toHaveProperty("disabled", false),
  );
  expect(screen.queryByText(/Bhutan/)).toBeNull();
});

it("keeps an edit from submitting on a failed preview and lets it retry", async () => {
  previewPoolListing
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ policy: "requiresApproval", policyVersion: "1" });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Harness lat={27.5} edit />
    </QueryClientProvider>,
  );
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Confirm" })).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(
    await screen.findByText("Changes to this Pool’s public listing may need approval."),
  ).toBeTruthy();
});
