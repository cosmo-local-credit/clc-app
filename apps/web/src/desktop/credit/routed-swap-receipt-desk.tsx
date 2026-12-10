import {
  RoutedSwapReceiptBody,
  RoutedSwapReviews,
} from "#/components/wallet/routed-swap-receipt-body";
import { PoolSwapReviewDesk } from "#/desktop/pools/swap-review-desk";
import { DeskCanvas, DeskTitle } from "#/desktop/ui/page";
import type { RoutedReceipt } from "#/features/credit/hooks/use-routed-swap-receipt";

export function RoutedSwapReceiptDesk({ receipt }: { receipt: RoutedReceipt }) {
  return (
    <DeskCanvas className="mx-auto max-w-2xl gap-4">
      <RoutedSwapReceiptBody
        receipt={receipt}
        heading={(title) => <DeskTitle>{title}</DeskTitle>}
      />
      <RoutedSwapReviews
        receipt={receipt}
        prompt={(address) => <PoolSwapReviewDesk poolAddress={address} />}
      />
    </DeskCanvas>
  );
}
