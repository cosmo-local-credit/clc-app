import { normalizeUserPool } from "@clc/api/features/pools/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vite-plus/test";

import { PoolEditDraft } from "./pool-edit-draft";

const address = "0x0000000000000000000000000000000000000001";
const request = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => vi.fn());
vi.mock("#/lib/api/regions", () => ({ regionsClient: { poolListingReview: request } }));
vi.mock("#/features/auth/hooks/use-auth-status", () => ({
  useAuthStatus: auth,
}));

function mount(version?: string) {
  const client = new QueryClient();
  const close = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <PoolEditDraft
        pool={{ ...normalizeUserPool({ address })!, listingEditVersion: version }}
        close={close}
      >
        {(draft) => <input aria-label="Listing name" readOnly value={draft?.name ?? "Published"} />}
      </PoolEditDraft>
    </QueryClientProvider>,
  );
  return close;
}

beforeEach(() => {
  request.mockReset();
  auth.mockReset().mockReturnValue({ session: { address } });
});

it("loads proposed values instead of seeding the editor from the live record", async () => {
  request.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({
    review: { id: "24" },
    proposed: { name: "New name" },
  });
  mount("24");
  expect(screen.getByText("Loading proposed listing…")).toBeTruthy();
  expect(screen.queryByLabelText("Listing name")).toBeNull();
  expect(await screen.findByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByLabelText("Listing name")).toHaveProperty("value", "New name");
  expect(request).toHaveBeenLastCalledWith(address, expect.any(AbortSignal));
});

it("allows closing without submitting when the reviewed version no longer matches", async () => {
  request.mockResolvedValue({ review: { id: "25" }, proposed: { name: "New name" } });
  const close = mount("24");
  fireEvent.click(await screen.findByRole("button", { name: "Close" }));
  expect(close).toHaveBeenCalledOnce();
  expect(screen.queryByLabelText("Listing name")).toBeNull();
});

it("does not request private review details when there is no current draft", () => {
  mount();
  expect(screen.getByLabelText("Listing name")).toHaveProperty("value", "Published");
  expect(request).not.toHaveBeenCalled();
});

it("waits for a wallet session before reading private draft data", () => {
  auth.mockReturnValue({ session: undefined });
  mount("24");
  expect(screen.getByText("Loading proposed listing…")).toBeTruthy();
  expect(screen.queryByLabelText("Listing name")).toBeNull();
  expect(request).not.toHaveBeenCalled();
});
