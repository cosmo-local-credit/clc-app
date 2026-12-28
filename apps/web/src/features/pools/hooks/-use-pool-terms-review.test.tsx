import { poolKeys } from "@clc/api/features/pools/queries";
import { minimumTermsUrls } from "@clc/core/lib/terms";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { TransactionPoolTerms } from "#/components/pools/transaction-pool-terms";
import { usePoolTermsReview } from "./use-pool-terms-review";

const load = vi.hoisted(() => vi.fn());
vi.mock("#/lib/api/pools", () => ({ poolsClient: { getPoolByAddress: load } }));

const poolA = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const poolB = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

function Review({ addresses }: { addresses: string[] }) {
  const review = usePoolTermsReview(addresses);
  return (
    <>
      <TransactionPoolTerms review={review} />
      <button type="button" disabled={!review.ready}>
        Sign
      </button>
    </>
  );
}

describe("pool agreement before signing", () => {
  it("retries failed lookups, deduplicates pools and clears notices when the destination changes", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const show = (addresses: string[]) => (
      <QueryClientProvider client={client}>
        <Review addresses={addresses} />
      </QueryClientProvider>
    );
    load
      .mockRejectedValueOnce(new Error("Unavailable"))
      .mockResolvedValueOnce({ name: "Rice market", address: poolA, terms: minimumTermsUrls.pool })
      .mockResolvedValueOnce({ name: "Local market", address: poolB, terms: "Independent rules" });
    const view = render(show([poolA, poolA.toUpperCase()]));
    const sign = screen.getByRole("button", { name: "Sign" });
    const retry = await screen.findByRole("button", { name: "Retry" });
    expect(sign.hasAttribute("disabled")).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
    fireEvent.click(retry);
    const link = await screen.findByRole("link", { name: "Minimum Pool Terms and Conditions" });
    expect(link.getAttribute("href")).toBe(minimumTermsUrls.pool);
    expect(sign.hasAttribute("disabled")).toBe(false);
    expect(load).toHaveBeenCalledTimes(2);
    view.rerender(show([poolB]));
    expect(screen.queryByRole("link")).toBeNull();
    await waitFor(() => expect(sign.hasAttribute("disabled")).toBe(false));
    expect(screen.getByText("Local market")).toBeTruthy();
    expect(screen.queryByText("Rice market")).toBeNull();
    expect(screen.getByText(/become the property of the pool owner/)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Minimum Pool Terms and Conditions" }).getAttribute("href"),
    ).toBe(minimumTermsUrls.pool);
    expect(screen.getByRole("link", { name: /Local market/ }).getAttribute("href")).toBe(
      "/pools/" + poolB + "?tab=info",
    );
    view.rerender(show([]));
    expect(screen.queryByRole("link")).toBeNull();
    expect(sign.hasAttribute("disabled")).toBe(false);
    expect(load).toHaveBeenCalledTimes(3);
    view.unmount();
    client.clear();
  });

  it("identifies an unnamed pool by address and shows the ownership notice once for a mixed route", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    load
      .mockResolvedValueOnce({ name: "", address: poolA, terms: null })
      .mockResolvedValueOnce({ name: "Market", address: poolB, terms: "Local rules" });
    const view = render(
      <QueryClientProvider client={client}>
        <Review addresses={[poolA, poolB, poolA]} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(poolA)).toBeTruthy();
    expect(screen.getByText("Market")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Minimum Pool Terms and Conditions" }).getAttribute("href"),
    ).toBe(minimumTermsUrls.pool);
    expect(screen.getByText(/become the property of the pool owner/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign" })).toHaveProperty("disabled", false);
    view.unmount();
    client.clear();
  });

  it("waits for current terms when the cache still holds a different agreement", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(poolKeys.detail(poolA), { address: poolA, terms: "Earlier rules" });
    load.mockResolvedValueOnce({
      name: "Rice market",
      address: poolA,
      terms: minimumTermsUrls.pool,
    });
    const view = render(
      <QueryClientProvider client={client}>
        <Review addresses={[poolA]} />
      </QueryClientProvider>,
    );
    const sign = screen.getByRole("button", { name: "Sign" });
    expect(sign.hasAttribute("disabled")).toBe(true);
    expect(
      await screen.findByRole("link", { name: "Minimum Pool Terms and Conditions" }),
    ).toBeTruthy();
    expect(sign.hasAttribute("disabled")).toBe(false);
    view.unmount();
    client.clear();
  });
});
