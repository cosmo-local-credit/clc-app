import { listingReviewCountQueryOptions } from "@clc/api/features/regions/queries";
import { isAdminRole, isRegionalAdminRole } from "@clc/core/features/users/roles";
import { useQuery } from "@tanstack/react-query";
import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { useActivityUnseen } from "#/features/wallet/hooks/use-activity-unseen";
import { regionsClient } from "#/lib/api/regions";
import { MESSAGING_ENABLED } from "#/lib/messaging-config";
import { useMessagingUnread } from "./use-messaging-unread";
import { useOperatorHelpdeskCount } from "./use-operator-helpdesk";

/**
 * Each Activity sub-tab's count and their sum, which is the Activity badge.
 * Notifications counts actionable listing reviews, not unseen inbox items.
 */
export function useActivityCounts(operator = false): {
  transactions: number;
  messages: number;
  notifications: number;
  helpdesk: number;
  total: number;
} {
  const transactions = useActivityUnseen().count;
  const { messages, helpdesk: userHelpdesk } = useMessagingUnread();
  const operatorCounts = useOperatorHelpdeskCount(operator);
  const helpdesk = operator ? (operatorCounts.data?.helpdeskNeedsReply ?? 0) : userHelpdesk;
  const { isAuthenticated, session } = useAuthStatus();
  const reviewer =
    MESSAGING_ENABLED &&
    isAuthenticated &&
    session &&
    (session.accountLifecycle ?? "ACTIVE") === "ACTIVE" &&
    (isAdminRole(session.role) || isRegionalAdminRole(session.role))
      ? session.address
      : "";
  const listing = useQuery(listingReviewCountQueryOptions(regionsClient, reviewer));
  const notifications = reviewer && !listing.isError ? (listing.data ?? 0) : 0;
  return {
    transactions,
    messages,
    notifications,
    helpdesk,
    total: transactions + messages + notifications + helpdesk,
  };
}
