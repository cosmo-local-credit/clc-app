import { additionalTerms, termsForUpdate } from "@clc/core/lib/terms";
import { BackendApiError } from "@clc/api/client/errors";
import { useRef } from "react";
import { usePoolListingPreview } from "#/components/regions/pool-listing-preview";
import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import type { UserPool } from "@clc/api/features/pools/client";
import type { LocationInput } from "@clc/core/features/location/logic";
import type { PoolListingSnapshot } from "@clc/core/features/regions/logic";
import { poolProfileTextSchema } from "@clc/core/features/pools/logic";
import { poolTermsMode, poolTermsModes } from "@clc/core/features/pools/terms";
import { useForm, useStore } from "@clc/core/lib/forms";
import { useLingui } from "@lingui/react/macro";
import { useIsMutating } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import {
  updatePoolProfileMutationKey,
  useUpdatePoolProfile,
} from "#/features/pools/hooks/use-update-pool-profile";
import { useTokenTags } from "#/hooks/use-deployment";
import { translateRecipientError } from "#/lib/recipient-error-i18n";

/** A stored place: the picker's country is never persisted, so it is not read back. */
type PoolPlace = Pick<LocationInput, "lat" | "lng" | "locationName">;

const profileFormSchema = poolProfileTextSchema.extend({
  imageUrl: z.string(),
  location: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      locationName: z.string().trim().min(1).max(200),
    })
    .or(z.undefined()),
  tags: z.array(z.string()),
  termsMode: z.enum(poolTermsModes),
});

/**
 * The owner's edit form for their pool's catalog record: every field the create
 * flow asked for, minus the chain facts a redeploy would be needed to change.
 * TanStack Form takes `defaultValues` once, so mount it only while editing.
 */
export function usePoolProfileForm({
  pool,
  proposed,
  onClose,
}: {
  pool: UserPool;
  proposed?: PoolListingSnapshot;
  onClose: () => void;
}) {
  const { t, i18n } = useLingui();
  const tagsQuery = useTokenTags();
  const update = useUpdatePoolProfile(pool.address);
  // A save outlives the view that started it: after a phone/desktop swap the
  // other view's press would write the record a second time.
  const inFlight = useIsMutating({ mutationKey: updatePoolProfileMutationKey(pool.address) }) > 0;
  const [imageBusy, setImageBusy] = useState(false);
  const edit = proposed ?? pool;
  const storedLocation: PoolPlace | undefined =
    edit.geoLat !== null && edit.geoLng !== null
      ? { locationName: edit.locationName ?? "", lat: edit.geoLat, lng: edit.geoLng }
      : undefined;

  const auth = useAuthStatus();
  const review = useRef<ReturnType<typeof usePoolListingPreview> | null>(null);
  const form = useForm({
    defaultValues: {
      displayName: edit.name ?? pool.name,
      description: edit.description ?? "",
      unitOfAccount: edit.unitOfAccount ?? "",
      imageUrl: edit.imageUrl ?? "",
      location: storedLocation,
      tags: edit.tags ?? [],
      email: pool.email ?? "",
      website: pool.website ?? "",
      phone: pool.phone ?? "",
      terms: additionalTerms("pool", edit.terms),
      termsMode: poolTermsMode(edit.terms),
    },
    validators: { onSubmit: profileFormSchema },
    onSubmit: async ({ value }) => {
      if (inFlight || (review.current?.required && !review.current.ready)) return;
      const listingPolicyVersion = review.current?.query.data?.policyVersion;
      try {
        const clearContactFields = (["email", "website", "phone"] as const).filter(
          (field) => Boolean(pool[field]?.trim()) && value[field].trim() === "",
        );
        const saved = await update.mutateAsync({
          ...(pool.listingEditVersion ? { listingEditVersion: pool.listingEditVersion } : {}),
          ...(listingPolicyVersion ? { listingPolicyVersion } : {}),
          // `name` is the effective label, not proof that an override exists, so
          // it is sent only once the owner has changed it. Entering the immutable
          // contract name clears an existing override instead of storing a
          // redundant copy of that name.
          ...(value.displayName === pool.name
            ? {}
            : {
                displayName:
                  pool.contractName && value.displayName === pool.contractName
                    ? ""
                    : value.displayName,
              }),
          description: value.description,
          unitOfAccount: value.unitOfAccount,
          email: value.email,
          website: value.website,
          phone: value.phone,
          ...(clearContactFields.length > 0 ? { clearContactFields } : {}),
          terms: termsForUpdate("pool", edit.terms, value.terms),
          // Preserved on omission by clc-core, so sent only when it changed; ""
          // is how the stored logo is removed.
          ...(value.imageUrl === (pool.imageUrl ?? "") ? {} : { imageUrl: value.imageUrl }),
          ...(proposed && proposed.bannerUrl !== pool.bannerUrl
            ? { bannerUrl: proposed.bannerUrl ?? "" }
            : {}),
          locationName: value.location?.locationName ?? "",
          geoLat: value.location?.lat ?? null,
          geoLng: value.location?.lng ?? null,
          tags: value.tags,
        });
        toast.success(
          saved?.submittedEditVersion
            ? t`Changes submitted for listing review.`
            : t`Pool details updated.`,
        );
        onClose();
      } catch (error) {
        if (error instanceof BackendApiError && error.code === "LISTING_POLICY_CHANGED") {
          void review.current?.query.refetch();
        }
        toast.error(
          translateRecipientError(error, i18n) ??
            (error instanceof Error ? error.message : t`Couldn't save the pool details.`),
        );
      }
    },
  });

  const location = useStore(form.store, (state) => state.values.location);
  const preview = usePoolListingPreview(auth.session?.address ?? "", location, true, {
    poolAddress: pool.address,
  });
  const staleDraft =
    preview.query.data !== undefined && preview.query.data.editVersion !== pool.listingEditVersion;
  const listing = { ...preview, ready: preview.ready && !staleDraft, staleDraft };
  review.current = listing;
  return { form, inFlight, tagsQuery, imageBusy, setImageBusy, listing };
}
