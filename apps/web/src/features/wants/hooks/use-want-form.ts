import { BackendApiError } from "@clc/api/client/errors";
import {
  myWantQueryOptions,
  saveWantMutationOptions,
  wantEditQueryOptions,
  wantKeys,
} from "@clc/api/features/wants/queries";
import { marketplaceKeys } from "@clc/api/features/marketplace/queries";
import { resourceLimitKeys } from "@clc/api/features/resource-limits/queries";
import type { LocationInput } from "@clc/core/features/location/logic";
import type { MarkerColor } from "@clc/core/features/markers/logic";
import { isAdminRole, isRegionalAdminRole } from "@clc/core/features/users/roles";
import { isHttpUrl } from "@clc/core/lib/contact";
import {
  defaultWantStartsAt,
  type Want,
  type WantMarkerIcon,
  wantWriteSchema,
} from "@clc/core/features/wants/logic";
import { useLingui } from "@lingui/react/macro";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { useAuthProfile } from "#/features/auth/hooks/use-profile";
import { tokenTagsQueryKey, useTokenTags } from "#/hooks/use-deployment";
import { useResourceUsage } from "#/hooks/use-resource-usage";
import { wantsClient } from "#/lib/api/wants";
import { useViewDraft } from "#/lib/view-drafts";

export type WantFormProfile = NonNullable<ReturnType<typeof useAuthProfile>["data"]>;
type WantFormLocation = Omit<LocationInput, "country"> & { country?: string };

/**
 * Names a Want's save, `"new"` for one being created, so a view that mounts
 * while it is still in flight (the phone/desktop swap) can see it.
 */
const wantSaveMutationKey = (id?: string) => [...wantKeys.all, "save", id ?? "new"] as const;

function localDateTime(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

/**
 * Keep completed image URLs and removals along with the written fields. Local
 * upload previews never leave the view that owns the upload.
 */
type WantDraft = {
  name: string;
  description: string;
  tags: string[];
  start: string;
  hasEnding: boolean;
  ending: string;
  location: WantFormLocation | undefined;
  contactText: string;
  shareEmail: boolean;
  sharePhone: boolean;
  markerIcon: WantMarkerIcon;
  imageUrl?: string | null;
};

/** What the Want editor loads before it can show the form: the profile, the Want, the allowance. */
export function useWantFormSources(id?: string) {
  const auth = useAuthStatus();
  const adminAddress =
    auth.isAuthenticated &&
    (isAdminRole(auth.session?.role) || isRegionalAdminRole(auth.session?.role))
      ? auth.session?.address
      : undefined;
  const ownerQuery = useQuery({
    ...myWantQueryOptions(wantsClient, auth.address ?? "", id ?? ""),
    enabled: Boolean(id && auth.address && !adminAddress),
  });
  const adminQuery = useQuery({
    ...wantEditQueryOptions(wantsClient, id ?? "", adminAddress),
    retry: false,
  });
  const wantQuery = adminAddress ? adminQuery : ownerQuery;
  const adminEditing = Boolean(
    adminAddress &&
    wantQuery.data &&
    adminAddress.toLowerCase() !== wantQuery.data.ownerAddress?.toLowerCase(),
  );
  const profile = useAuthProfile();
  const usage = useResourceUsage(!id);
  return {
    wantQuery,
    adminEditing,
    profile,
    usage,
    loading: profile.isPending || (!!id && wantQuery.isPending),
    failed: profile.isError || (!!id && wantQuery.isError),
    retry: () => {
      void profile.refetch();
      if (id) void wantQuery.refetch();
    },
  };
}

/** Field state, save and the close/delete lifecycle of the Want editor. */
export function useWantForm({
  want,
  profile,
  adminEditing = false,
}: {
  want?: Want;
  profile: WantFormProfile;
  adminEditing?: boolean;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const tagsQuery = useTokenTags();
  const { address: account } = useAuthStatus();
  const viewDraft = useViewDraft<WantDraft>({
    scope: want ? `${adminEditing ? "want-admin-edit" : "want-edit"}:${want.id}` : "want-new",
    account,
  });
  const restored = viewDraft.restored;
  const initialLocation = useMemo<WantFormLocation | undefined>(() => {
    if (want)
      return {
        lat: want.geoLat,
        lng: want.geoLng,
        locationName: want.locationName,
        country: adminEditing ? undefined : profile.country,
      };
    if (profile.geoLat == null || profile.geoLng == null || !profile.locationName) return undefined;
    return {
      lat: profile.geoLat,
      lng: profile.geoLng,
      locationName: profile.locationName,
      country: profile.country,
    };
  }, [adminEditing, profile, want]);
  const emailAvailable =
    adminEditing || (!!profile.email && !profile.email.toLowerCase().endsWith("@clc.local"));
  const phoneAvailable = adminEditing || !!profile.phone?.trim();
  // The editor as it opens, before anyone has typed: the draft is only kept
  // while the fields differ from this.
  const [pristine] = useState<WantDraft>(() => ({
    name: want?.name ?? "",
    description: want?.description ?? "",
    tags: want?.tags ?? [],
    start: localDateTime(want?.startsAt ?? defaultWantStartsAt()),
    hasEnding: want?.expiresAt !== null && !!want?.expiresAt,
    ending: want?.expiresAt ? localDateTime(want.expiresAt) : "",
    location: initialLocation,
    contactText: want?.contactText ?? "",
    shareEmail: !!want && ((want.contactPermission ?? 0) & 1) === 1 && emailAvailable,
    sharePhone: !!want && ((want.contactPermission ?? 0) & 2) === 2 && phoneAvailable,
    markerIcon: want?.markerIcon ?? "question",
    imageUrl: want?.imageUrl ?? null,
  }));
  // A restored draft wins over the loaded Want. Contact sharing is still bound
  // by what the profile can offer now.
  const seed = { ...pristine, ...restored };
  const [name, setName] = useState(seed.name);
  const [description, setDescription] = useState(seed.description);
  const [tags, setTags] = useState<string[]>(seed.tags);
  const [start, setStart] = useState(seed.start);
  const [hasEnding, setHasEnding] = useState(seed.hasEnding);
  const [ending, setEnding] = useState(seed.ending);
  const [location, setLocation] = useState<WantFormLocation | undefined>(seed.location);
  const [imageUrl, setImageUrl] = useState<string | null>(seed.imageUrl ?? null);
  const [imageBusy, setImageBusy] = useState(false);
  const [contactText, setContactText] = useState(seed.contactText);
  const [shareEmail, setShareEmail] = useState(seed.shareEmail && emailAvailable);
  const [sharePhone, setSharePhone] = useState(seed.sharePhone && phoneAvailable);
  const [markerIcon, setMarkerIcon] = useState<WantMarkerIcon>(seed.markerIcon);
  const { save: saveDraft, clear: clearDraft } = viewDraft;
  useEffect(() => {
    const current: WantDraft = {
      name,
      description,
      tags,
      start,
      hasEnding,
      ending,
      location,
      contactText,
      shareEmail,
      sharePhone,
      markerIcon,
      ...(imageUrl === null || imageUrl === "" || isHttpUrl(imageUrl) ? { imageUrl } : {}),
    };
    if (JSON.stringify(current) === JSON.stringify(pristine)) clearDraft();
    else saveDraft(current);
  }, [
    clearDraft,
    contactText,
    description,
    ending,
    hasEnding,
    imageUrl,
    location,
    markerIcon,
    name,
    pristine,
    saveDraft,
    shareEmail,
    sharePhone,
    start,
    tags,
  ]);
  const markerColor: MarkerColor = want?.markerColor ?? "orange";
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    ...saveWantMutationOptions(
      wantsClient,
      queryClient,
      want?.id,
      want?.status === "CLOSED",
      adminEditing,
    ),
    mutationKey: wantSaveMutationKey(want?.id),
  });
  // A save outlives the view that started it: after a phone/desktop swap the
  // other view's press would write the Want a second time.
  const inFlight = useIsMutating({ mutationKey: wantSaveMutationKey(want?.id) }) > 0;
  const lifecycle = useMutation({
    mutationFn: (action: "close" | "delete") =>
      action === "close" ? wantsClient.close(want?.id ?? "") : wantsClient.remove(want?.id ?? ""),
    onSuccess: async () => {
      clearDraft();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: wantKeys.all }),
        queryClient.invalidateQueries({ queryKey: marketplaceKeys.all }),
        queryClient.invalidateQueries({ queryKey: resourceLimitKeys.all }),
      ]);
      await navigate({ to: "/", search: { tab: "wallet" }, replace: true });
    },
    onError: () => setError(t`Couldn't save this Want. Try again.`),
  });

  const submit = async () => {
    if (inFlight || (adminEditing && !want)) return;
    setError(null);
    if (!location) {
      setError(t`Choose a location.`);
      return;
    }
    const startDate = new Date(start);
    const endDate = hasEnding && ending ? new Date(ending) : null;
    const input = {
      name,
      description,
      tags,
      startsAt: Number.isNaN(startDate.getTime()) ? "" : startDate.toISOString(),
      expiresAt:
        endDate && !Number.isNaN(endDate.getTime()) ? endDate.toISOString() : hasEnding ? "" : null,
      location,
      imageUrl,
      contactText: contactText.trim() || null,
      shareEmail,
      sharePhone,
      markerIcon,
      markerColor,
    };
    const parsed = wantWriteSchema.safeParse(input);
    if (!parsed.success) {
      setError(t`Check the Want details.`);
      return;
    }
    try {
      const saved = await save.mutateAsync(parsed.data);
      clearDraft();
      await queryClient.invalidateQueries({ queryKey: tokenTagsQueryKey });
      if (
        saved.listingStatus === "pending" ||
        saved.listingStatus === "denied" ||
        saved.submittedEditVersion
      ) {
        await navigate({
          to: "/wants/$wantId",
          params: { wantId: saved.id },
          search: { review: true },
          replace: true,
        });
      } else if (saved.state === "active") {
        await navigate({
          to: "/wants/$wantId",
          params: { wantId: saved.id },
          search: adminEditing ? {} : { from: "wallet" },
          replace: true,
        });
      } else {
        await navigate({
          to: "/wallet/wants/$wantId/edit",
          params: { wantId: saved.id },
          replace: true,
        });
      }
    } catch (cause) {
      setError(
        cause instanceof BackendApiError && cause.code === "E11"
          ? t`Want limit reached. Ask an administrator to increase your allowance.`
          : t`Couldn't save this Want. Try again.`,
      );
    }
  };

  const runLifecycle = (action: "close" | "delete") => {
    if (adminEditing) return;
    setError(null);
    lifecycle.mutate(action);
  };

  return {
    tagOptions: tagsQuery.data ?? [],
    name,
    setName,
    description,
    setDescription,
    tags,
    setTags,
    start,
    setStart,
    hasEnding,
    setHasEnding,
    ending,
    setEnding,
    location,
    setLocation,
    imageUrl,
    setImageUrl,
    imageBusy,
    setImageBusy,
    contactText,
    setContactText,
    emailAvailable,
    phoneAvailable,
    shareEmail,
    setShareEmail,
    sharePhone,
    setSharePhone,
    markerIcon,
    setMarkerIcon,
    markerColor,
    error,
    /** A save is in flight, from this view or the one it replaced. */
    inFlight,
    lifecycle,
    submit,
    runLifecycle,
  };
}
