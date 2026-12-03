import { PoolSwapReviewPrompt } from "#/components/reviews/redemption-review-prompt";
import {
  RoutedSwapReceiptBody,
  RoutedSwapReviews,
} from "#/components/wallet/routed-swap-receipt-body";
import type { RoutedReceipt } from "../hooks/use-routed-swap-receipt";

export function RoutedSwapReceiptPage({ receipt }: { receipt: RoutedReceipt }) {
  return (
    <div className="flex flex-col gap-3 bg-background px-6 pt-[calc(env(safe-area-inset-top)+1.75rem)] pb-bottom-nav">
      <RoutedSwapReceiptBody
        receipt={receipt}
        heading={(title) => (
          <h1 className="font-heading text-[1.75rem] font-bold leading-tight">{title}</h1>
        )}
      />
      <RoutedSwapReviews
        receipt={receipt}
        prompt={(address) => <PoolSwapReviewPrompt address={address} />}
      />
    </div>
  );
}
