import { createFileRoute } from "@tanstack/react-router";

import { useAdminSession } from "#/features/auth/admin-session";
import { ListingReviewQueue } from "#/features/regions/listing-review-queue";

export const Route = createFileRoute("/_shell/resources")({
  component: ResourcesPage,
});

function ResourcesPage() {
  const session = useAdminSession();
  return session.status === "authenticated" ? (
    <ListingReviewQueue viewer={session.operator.address} />
  ) : null;
}
