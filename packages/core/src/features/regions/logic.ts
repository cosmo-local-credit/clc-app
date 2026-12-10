import { z } from "zod";

const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const ring = z
  .array(position)
  .min(4)
  .refine((points) => {
    const first = points[0]!;
    const last = points.at(-1)!;
    return first[0] === last[0] && first[1] === last[1];
  });
const polygon = z.array(ring).min(1);

// Only the server decides whether the geometry is valid and can be activated.
export const regionBoundarySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Polygon"), coordinates: polygon, crs: z.never().optional() }),
  z.object({
    type: z.literal("MultiPolygon"),
    coordinates: z.array(polygon).min(1),
    crs: z.never().optional(),
  }),
]);

const countryCode = z.string().regex(/^[A-Z]{3}$/);

export const regionCountrySchema = z.object({ code: countryCode, name: z.string().min(1) });
export const regionCountryBoundarySchema = regionCountrySchema.extend({
  boundary: regionBoundarySchema,
});

export const listingKinds = ["catalog", "want", "voucher", "post", "pool"] as const;
export const listingKindSchema = z.enum(listingKinds);
export type ListingKind = z.infer<typeof listingKindSchema>;
const listingPolicySchema = z.enum(["automatic", "requiresApproval"]);
export const listingStatusSchema = z.enum(["pending", "approved", "denied"]);
const listingEditPolicySchema = z.enum(["inherit", "automatic", "requiresApproval"]);
const listingEditPoliciesSchema = z.partialRecord(listingKindSchema, listingEditPolicySchema);
const trustedAccountSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["account", "safe"]),
  address: z.string(),
  username: z.string().nullable(),
});

export type ListingEditPolicy = z.infer<typeof listingEditPolicySchema>;
export type ListingEditPolicies = z.infer<typeof listingEditPoliciesSchema>;
export type TrustedRegionAccount = z.infer<typeof trustedAccountSchema>;

const listingPoliciesSchema = z.partialRecord(listingKindSchema, listingPolicySchema);

export type ListingPolicy = z.infer<typeof listingPolicySchema>;
export type ListingStatus = z.infer<typeof listingStatusSchema>;
export type ListingPolicies = z.infer<typeof listingPoliciesSchema>;

export function isUnlisted(status: ListingStatus | undefined): boolean {
  return status === "pending" || status === "denied";
}

export const listingPreviewSchema = z.object({
  policy: listingPolicySchema,
  policyVersion: z.string().min(1),
  regionName: z.string().optional(),
  editVersion: z.string().optional(),
});

export const listingReviewSchema = z.object({
  id: z.string().min(1),
  kind: listingKindSchema,
  action: z.enum(["newListing", "edit"]).optional(),
  chainId: z.number().int().positive(),
  address: z.string().min(1),
  resourceRef: z.string().min(1).optional(),
  name: z.string(),
  status: listingStatusSchema,
  regionName: z.string().nullable(),
  submittedAt: z.string(),
  decidedAt: z.string().nullable(),
  denialReason: z.string().nullable(),
  username: z.string().nullable(),
  profileAddress: z.string().nullable(),
});

export const poolListingSnapshotSchema = z.object({
  name: z.string().nullable(),
  description: z.string().nullable(),
  unitOfAccount: z.string().nullable(),
  terms: z.string().nullable(),
  locationName: z.string().nullable(),
  geoLat: z.number().nullable(),
  geoLng: z.number().nullable(),
  imageUrl: z.string().nullable(),
  bannerUrl: z.string().nullable(),
  tags: z.array(z.string()).nullable(),
});

export type PoolListingSnapshot = z.infer<typeof poolListingSnapshotSchema>;

export type ListingReview = z.infer<typeof listingReviewSchema>;
export type ListingReviewView = "queue" | "outcomes";

export const resourceListingDetailSchema = z.object({
  name: z.string(),
  canEdit: z.boolean(),
  canRetire: z.boolean(),
  canRestore: z.boolean(),
  review: listingReviewSchema.nullable(),
  published: z.record(z.string(), z.unknown()).nullable(),
  proposed: z.record(z.string(), z.unknown()).nullable(),
  canDecide: z.boolean(),
  selfReview: z.boolean(),
  canResubmit: z.boolean(),
  canDiscard: z.boolean(),
  preview: listingPreviewSchema.nullable(),
});

export type ResourceListingDetail = z.infer<typeof resourceListingDetailSchema>;

export const regionOverlaySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  revision: z.number().int().positive(),
  boundary: regionBoundarySchema,
});

export type RegionOverlay = z.infer<typeof regionOverlaySchema>;

export const regionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  countryCode: countryCode.nullable(),
  active: z.boolean(),
  revision: z.number().int().positive(),
  boundary: regionBoundarySchema,
  poolApproval: z.boolean(),
  listingPolicies: listingPoliciesSchema.optional(),
  listingEditPolicies: listingEditPoliciesSchema.optional(),
  trustedAccounts: z.array(trustedAccountSchema).optional(),
  reviewableKinds: z.array(listingKindSchema).optional(),
  assignedAdmins: z.array(z.object({ address: z.string(), username: z.string().nullable() })),
});

export type RegionBoundary = z.infer<typeof regionBoundarySchema>;
export type Region = z.infer<typeof regionSchema>;
export type RegionInput = Pick<
  Region,
  | "name"
  | "countryCode"
  | "active"
  | "boundary"
  | "poolApproval"
  | "listingPolicies"
  | "listingEditPolicies"
>;

/** Only differences are shown to staff. A coordinate pair is one reviewed value. */
export function poolListingChanges(
  current: Partial<PoolListingSnapshot>,
  proposed: PoolListingSnapshot,
) {
  const texts = [
    "name",
    "description",
    "terms",
    "unitOfAccount",
    "locationName",
    "imageUrl",
    "bannerUrl",
  ] as const;
  const pin = (listing: Partial<PoolListingSnapshot>) =>
    listing.geoLat == null || listing.geoLng == null ? "" : `${listing.geoLat}, ${listing.geoLng}`;
  return [
    ...texts.map((field) => ({
      field,
      before: current[field] ?? "",
      after: proposed[field] ?? "",
    })),
    {
      field: "pin" as const,
      before: pin(current),
      after: pin(proposed),
    },
    {
      field: "tags" as const,
      before: [...(current.tags ?? [])].sort().join(", "),
      after: [...(proposed.tags ?? [])].sort().join(", "),
    },
  ].filter(({ before, after }) => before !== after);
}

export function resourceListingChanges(
  published: Record<string, unknown> | null,
  proposed: Record<string, unknown> | null,
) {
  function groupPin(snapshot: Record<string, unknown> | null) {
    const { geoLat, geoLng, ...fields } = snapshot ?? {};
    return typeof geoLat === "number" && typeof geoLng === "number"
      ? { ...fields, pin: [geoLng, geoLat] }
      : fields;
  }
  const before = groupPin(published);
  const after = groupPin(proposed);
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((field) => {
    const previous = before[field] ?? null;
    const next = after[field] ?? null;
    return JSON.stringify(previous) === JSON.stringify(next)
      ? []
      : [{ field, before: previous, after: next }];
  });
}
