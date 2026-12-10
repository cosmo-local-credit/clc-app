import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";
import { z } from "zod";

import { AuthenticatedRoute } from "#/components/auth/authenticated-route";
import { LayoutSwitch } from "#/desktop/switch";
import { sendSwapReturnSearchSchema } from "#/features/wallet/send-receipt-search";
import { SendAmountPage } from "#/features/wallet/ui";

const SendDesk = lazy(() =>
  import("#/desktop/wallet/send-desk").then((module) => ({ default: module.SendDesk })),
);

const searchSchema = z.object({
  /** Contract address of the token to preselect. */
  token: z.string().optional().catch(undefined),
  /** Resolved recipient address from the send-to step. */
  recipient: z.string().optional().catch(undefined),
  /** Human-readable recipient label from lookup or address book. */
  recipientLabel: z.string().optional().catch(undefined),
  /** Amount to seed the field with, carried in from a shortcut such as post-swap send. */
  amount: z.string().optional().catch(undefined),
  /**
   * Pool to return to after a deposit or a redemption from its swap receipt.
   * An address rather than a path so the exit stays on the Pool detail route.
   */
  returnPool: z.string().optional().catch(undefined),
  ...sendSwapReturnSearchSchema.shape,
});

export const Route = createFileRoute("/_nav/wallet/send/amount")({
  staticData: { navOwner: "wallet", desktop: "fill" },
  validateSearch: searchSchema,
  component: SendAmountRoute,
});

function SendAmountRoute() {
  const search = Route.useSearch();
  return (
    <AuthenticatedRoute>
      <LayoutSwitch
        mobile={<SendAmountPage {...search} />}
        desktop={<SendDesk step="amount" token={search.token} amount={search.amount} />}
      />
    </AuthenticatedRoute>
  );
}
