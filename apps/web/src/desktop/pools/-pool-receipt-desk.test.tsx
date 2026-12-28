import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";
import { PoolReceiptDesk } from "./pool-receipt-desk";

const address = "0x3333333333333333333333333333333333333333";
const useReceipt = vi.hoisted(() => vi.fn());
vi.mock("#/features/pools/hooks/use-pool-deployment-receipt", () => ({
  usePoolDeploymentReceipt: useReceipt,
}));

it("keeps additional terms and contacts off the compact publishing receipt", () => {
  useReceipt.mockReturnValue({
    draft: {
      name: "Kilifi market",
      symbol: "KIL",
      unitOfAccount: "KES",
      pricing: "relative",
      feePolicyDefault: "0",
      feeAddress: "",
      email: "market@example.org",
      terms: "https://kilifi.test/hours",
    },
  });
  render(<PoolReceiptDesk />);
  expect(screen.getByText("Kilifi market")).toBeTruthy();
  expect(screen.queryByText("market@example.org")).toBeNull();
  expect(screen.queryByText("https://kilifi.test/hours")).toBeNull();
  expect(screen.queryByText("Additional terms")).toBeNull();
});

it.each([
  ["pending", "Pending listing approval"],
  ["approved", "Deployment confirmed"],
] as const)("shows a deployed Pool with %s listing status", (listingStatus, statusLabel) => {
  const exit = vi.fn();
  useReceipt.mockReturnValue({
    contract: { address, name: "New pool", symbol: "NEW" },
    confirmed: true,
    listingStatus,
    failed: false,
    exit,
  });
  render(<PoolReceiptDesk trackingId="tracking-1" />);

  expect(screen.getByRole("heading", { name: "NEW deployed" })).toBeTruthy();
  expect(screen.getByText(statusLabel)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "View pool" }));
  expect(exit).toHaveBeenCalledExactlyOnceWith(`/pools/${address}`);
});
