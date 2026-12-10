import { BackendApiError } from "@clc/api/client/errors";
import {
  catalogKeys,
  catalogMutationKeys,
  deleteCatalogMutationOptions,
  saveCatalogMutationOptions,
} from "@clc/api/features/catalogs/queries";
import { catalogWriteSchema, type Catalog } from "@clc/core/features/catalogs/logic";
import type { LocationInput } from "@clc/core/features/location/logic";
import { isUnlisted } from "@clc/core/features/regions/logic";
import { isHttpUrl } from "@clc/core/lib/contact";
import { useForm } from "@clc/core/lib/forms";
import { useLingui } from "@lingui/react/macro";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { useTokenTags } from "#/hooks/use-deployment";
import { catalogsClient } from "#/lib/api/catalogs";
import { useViewDraft } from "#/lib/view-drafts";

export type CatalogPlace = Omit<LocationInput, "country">;

const formSchema = z.object({
  name: catalogWriteSchema.shape.name,
  description: catalogWriteSchema.shape.description,
  imageUrl: catalogWriteSchema.shape.imageUrl,
  tags: catalogWriteSchema.shape.tags,
  location: z
    .object({
      lat: catalogWriteSchema.shape.geoLat,
      lng: catalogWriteSchema.shape.geoLng,
      locationName: catalogWriteSchema.shape.locationName,
    })
    .optional()
    .refine((value): boolean => !!value, "Choose a location"),
});

type CatalogFormValues = z.input<typeof formSchema>;

/**
 * Keep completed image URLs and removals along with the written fields. Local
 * upload previews never leave the view that owns the upload.
 */
type CatalogDraft = Omit<CatalogFormValues, "imageUrl"> &
  Pick<Partial<CatalogFormValues>, "imageUrl">;

function catalogDraftOf(values: CatalogFormValues): CatalogDraft {
  const { imageUrl, ...fields } = values;
  return imageUrl == null || imageUrl === "" || isHttpUrl(imageUrl)
    ? { ...fields, imageUrl }
    : fields;
}

/** Form state and save for creating or editing a catalog. */
export function useCatalogForm({
  catalog,
  initialPlace,
  onSaved,
}: {
  catalog?: Catalog;
  initialPlace?: CatalogPlace;
  onSaved: (catalog: Catalog) => void | Promise<void>;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const save = useMutation(saveCatalogMutationOptions(catalogsClient, queryClient, catalog?.id));
  const remove = useMutation(
    deleteCatalogMutationOptions(catalogsClient, queryClient, catalog?.id ?? "new"),
  );
  // A save outlives the view that started it: after a phone/desktop swap the
  // other view's press would write the catalog a second time.
  const inFlight = useIsMutating({ mutationKey: catalogMutationKeys.save(catalog?.id) }) > 0;
  const deletingCount = useIsMutating({
    mutationKey: catalogMutationKeys.remove(catalog?.id ?? "new"),
  });
  const deleting = !!catalog && deletingCount > 0;
  const [imageBusy, setImageBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tagsQuery = useTokenTags();
  const { address: account, isAuthenticated, session } = useAuthStatus();
  const canDelete = Boolean(
    isAuthenticated &&
    session?.address &&
    catalog &&
    session.address.toLowerCase() === catalog.ownerAddress.toLowerCase(),
  );
  const viewDraft = useViewDraft<CatalogDraft>({
    scope: catalog ? `catalog-edit:${catalog.id}` : "catalog-create",
    account,
  });
  const restored = viewDraft.restored;
  const defaultValues: CatalogFormValues = {
    name: catalog?.name ?? "",
    description: catalog?.description ?? "",
    imageUrl: catalog?.imageUrl ?? "",
    tags: catalog?.tags ?? [],
    location: catalog
      ? { lat: catalog.geoLat, lng: catalog.geoLng, locationName: catalog.locationName }
      : initialPlace,
  };
  // The form as it opened, before anyone has typed: the draft is only kept
  // while the fields differ from this.
  const [opened] = useState(() => JSON.stringify(catalogDraftOf(defaultValues)));
  const form = useForm({
    // What was typed in the other view goes on top of the loaded catalog.
    defaultValues: restored ? { ...defaultValues, ...restored } : defaultValues,
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      if (inFlight || deleting || !value.location) return;
      setError(null);
      try {
        const saved = await save.mutateAsync({
          name: value.name,
          description: value.description,
          imageUrl: value.imageUrl,
          geoLat: value.location.lat,
          geoLng: value.location.lng,
          locationName: value.location.locationName,
          tags: value.tags,
        });
        viewDraft.clear();
        // A creation from Add to catalog still has to attach the chosen item.
        // The create flow opens review after handling that second write.
        if (catalog && (isUnlisted(saved.listingStatus) || saved.submittedEditVersion)) {
          await navigate({
            to: "/catalogs/$catalogId",
            params: { catalogId: saved.id },
            search: { review: true },
            replace: true,
          });
        } else {
          await onSaved(saved);
        }
      } catch (cause) {
        setError(
          cause instanceof BackendApiError && cause.code === "E11"
            ? t`Catalog limit reached. Ask an administrator to increase your allowance.`
            : t`Couldn't save the catalog. Try again.`,
        );
        if (cause instanceof BackendApiError && cause.code === "E11")
          await queryClient.invalidateQueries({ queryKey: ["clc", "catalogs", "mine"] });
      }
    },
  });
  const { save: saveViewDraft, clear: clearViewDraft } = viewDraft;
  useEffect(() => {
    let seen: unknown;
    const sync = () => {
      const { values } = form.store.state;
      // Submitting and validating also touch the store; only a changed value
      // may write, or a cleared draft would come straight back.
      if (values === seen) return;
      seen = values;
      const fields = catalogDraftOf(values);
      if (JSON.stringify(fields) === opened) clearViewDraft();
      else saveViewDraft(fields);
    };
    sync();
    const subscription = form.store.subscribe(sync);
    return () => subscription.unsubscribe();
  }, [clearViewDraft, form, opened, saveViewDraft]);

  const deleteCatalog = async () => {
    if (!catalog || !canDelete || inFlight || deleting) return false;
    setError(null);
    try {
      await remove.mutateAsync();
      viewDraft.clear();
      toast.success(t`Catalog deleted.`);
      await navigate({ to: "/", search: { tab: "wallet" }, replace: true });
      queryClient.removeQueries({ queryKey: catalogKeys.detail(catalog.id), exact: true });
      return true;
    } catch {
      setError(t`Couldn't delete the catalog. Try again.`);
      return false;
    }
  };

  return {
    form,
    canDelete,
    inFlight,
    deleting,
    deleteCatalog,
    imageBusy,
    setImageBusy,
    error,
    tagOptions: tagsQuery.data ?? [],
  };
}
