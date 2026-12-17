import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";

import { SendShareDesk } from "./send-share-desk";

const recipient = "0x1111111111111111111111111111111111111111";
const token = "0x2222222222222222222222222222222222222222";
const share = vi.fn();

vi.mock("#/features/auth/hooks/use-profile", () => ({ useAuthProfile: () => ({ data: {} }) }));
vi.mock("#/features/wallet/hooks/use-send-share", () => ({
  useSendShareEligibility: () => ({ data: true }),
  useCreateSendShare: () => ({ mutateAsync: share }),
}));
vi.mock("#/features/home/hooks/use-market-voucher-detail", () => ({
  useCurrentMarketVoucherDetail: () => ({
    data: { ownerAddress: recipient, voucherUoa: "BTN", voucherValue: "2" },
  }),
}));
vi.mock("#/features/home/hooks/use-voucher-offerings", () => ({
  useCurrentVoucherOfferingsInfinite: () => ({
    data: {
      pages: [
        {
          offerings: [
            {
              id: "lunch",
              voucherAddress: token,
              name: "Lunch",
              pricePerUnit: "100–200",
              unitLabel: "serving",
            },
          ],
        },
      ],
    },
  }),
}));

it("shares a desktop order with the quantity and seller's price range without a total", async () => {
  render(
    <SendShareDesk
      txHash={`0x${"ab".repeat(32)}`}
      recipientAddress={recipient}
      tokenAddress={token}
    />,
  );
  fireEvent.click(screen.getByRole("checkbox", { name: /Add Lunch to order/ }));
  fireEvent.click(screen.getByRole("button", { name: "Increase Lunch quantity" }));
  expect(screen.getByText("100–200 BTN / serving")).toBeTruthy();
  expect(screen.queryByText("Order total")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Share" }));
  await waitFor(() =>
    expect(share).toHaveBeenCalledExactlyOnceWith({
      permission: 0,
      note: "Order\n- 2 × Lunch — 100–200 BTN / serving",
    }),
  );
});
