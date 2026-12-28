import {
  additionalTerms,
  termsForUpdate,
  termsMode,
  type TermsMode,
  termsValidators,
} from "@clc/core/lib/terms";
import { AdditionalTermsInput } from "#/components/admin/additional-terms";
import {
  poolListingPreviewQueryOptions,
  poolListingReviewQueryOptions,
} from "@clc/api/features/regions/queries";
import { useAdminSession } from "#/features/auth/admin-session";
import { useRef, useState } from "react";
import { tokenTagsQueryOptions } from "@clc/api/features/deployments/queries";
import type { UserPool } from "@clc/api/features/pools/client";
import { isUnlisted, type PoolListingSnapshot } from "@clc/core/features/regions/logic";
import { poolDescriptionSchema } from "@clc/core/features/pools/logic";
import { isUnitOfAccount, normalizeUnitOfAccount } from "@clc/core/lib/currencies";
import {
  optionalEmailSchema,
  optionalPhoneSchema,
  optionalTermsSchema,
  optionalWebsiteSchema,
} from "@clc/core/lib/contact";
import { getFieldError, useForm, useStore } from "@clc/core/lib/forms";
import { storedImageUrlSchema } from "@clc/core/lib/image-url";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { SectionLabel } from "#/components/admin/section-heading";
import { UnitOfAccountCombobox } from "#/components/admin/unit-of-account-combobox";
import { ImageUploadField } from "#/components/admin/image-upload-field";
import { LocationField } from "#/components/admin/location-field";
import { PublicDisclosureNote } from "#/components/admin/public-disclosure-note";
import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "#/components/ui/sheet";
import { TagCombobox } from "#/components/ui/tag-combobox";
import { Textarea } from "#/components/ui/textarea";
import { clcApi } from "#/lib/api";
import { isStorageConfigured } from "#/lib/storage";

import { useUpdatePoolProfile } from "../use-update-pool-profile";

/**
 * Contact validation is the product's, not this screen's: the same optional
 * email, E.164 phone and URL rules apply here, in signup, and on a voucher's
 * issuer contact, and clc-core validates the same shapes on the way in.
 *
 * The description reuses the publish schema so a pool cannot be edited into a
 * state its own create form would have rejected.
 */
const profileSchema = z
  .object({
    description: poolDescriptionSchema.or(z.literal("")),
    unitOfAccount: z
      .string()
      .trim()
      .transform((value) => (value ? normalizeUnitOfAccount(value) : ""))
      .refine((value) => value === "" || isUnitOfAccount(value), {
        message: "Use 32 characters or fewer",
      }),
    email: optionalEmailSchema,
    website: optionalWebsiteSchema,
    phone: optionalPhoneSchema,
    terms: optionalTermsSchema,
    // Uploaded before they reach the form, so the only rule left is the one the
    // catalog column enforces: a URL or nothing.
    imageUrl: storedImageUrlSchema,
    bannerUrl: storedImageUrlSchema,
    locationName: z.string().trim().max(200, { message: "Location name is too long" }),
    latitude: z.string(),
    longitude: z.string(),
    tags: z.array(z.string()),
  })
  .superRefine((value, ctx) => {
    // A label with no pin, or a pin with no label, describes a place nobody can
    // point at. clc-core rejects the pair and pools_geo_valid backstops it, so
    // catching it here is only about naming the field before a round trip.
    const hasPin = value.latitude !== "" && value.longitude !== "";
    if (hasPin === (value.locationName !== "")) return;

    ctx.addIssue({
      code: "custom",
      path: hasPin ? ["locationName"] : ["latitude"],
      message: hasPin ? "Name the place this pin marks" : "Click the map to place this pool",
    });
  });

/**
 * Edits to a pool's off-chain record, in a right-side sheet.
 *
 * Only the left half of the profile card is here — the catalog's half. Name,
 * symbol, decimals, the owner and every dependency address mirror SwapPool, and
 * an operator retyping one of those would produce a catalog that disagrees with
 * the chain while winning on every screen that reads it. Those change by
 * transacting; the endpoint does not accept them at all.
 *
 * Images are absent for a different reason: there is no upload contract yet, and
 * a control that cannot do anything is worse than its absence.
 */
type PoolEditorProps = { pool: UserPool; open: boolean; onClose: () => void };

export function EditPoolProfileSheet(props: PoolEditorProps) {
  if (!props.open) return null;
  return props.pool.listingEditVersion ? (
    <EditProposedPool key={props.pool.listingEditVersion} {...props} />
  ) : (
    <EditPoolRecord {...props} />
  );
}

function EditProposedPool(props: PoolEditorProps) {
  const session = useAdminSession();
  const viewer = session.status === "authenticated" ? session.operator.address : "";
  const query = useQuery(poolListingReviewQueryOptions(clcApi.regions, viewer, props.pool.address));
  if (
    !query.isError &&
    query.data?.review.id === props.pool.listingEditVersion &&
    query.data?.proposed
  ) {
    return <EditPoolRecord {...props} proposed={query.data.proposed} />;
  }
  return (
    <Sheet
      open={props.open}
      onOpenChange={(next) => {
        if (!next) props.onClose();
      }}
    >
      <SheetContent className="w-full bg-card shadow-none data-[side=right]:sm:max-w-[32rem]">
        <SheetHeader>
          <SheetTitle>Edit proposed Pool listing</SheetTitle>
          <SheetDescription>{props.pool.name}</SheetDescription>
        </SheetHeader>
        {query.isError ? (
          <div className="space-y-2 p-4 text-sm" role="alert">
            <p>Couldn’t load the proposed listing.</p>
            <Button variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <p role="status" className="p-4 text-sm text-muted-foreground">
            {query.data
              ? "The proposal changed. Close and reopen the editor."
              : "Loading proposed listing…"}
          </p>
        )}
      </SheetContent>
    </Sheet>
  );
}

function EditPoolRecord({
  pool,
  open,
  onClose,
  proposed,
}: PoolEditorProps & { proposed?: PoolListingSnapshot }) {
  const tokenTags = useQuery(tokenTagsQueryOptions(clcApi.deployments));
  const update = useUpdatePoolProfile(pool.address);

  const session = useAdminSession();
  const viewer = session.status === "authenticated" ? session.operator.address : "";
  const policy = useRef<{ ready: boolean; version?: string; refresh: () => void }>({
    ready: true,
    refresh: () => {},
  });
  const edit = proposed ?? pool;
  const [mode, setMode] = useState<TermsMode>(() => termsMode(additionalTerms("pool", edit.terms)));
  const form = useForm({
    defaultValues: {
      description: edit.description ?? "",
      unitOfAccount: edit.unitOfAccount ?? "",
      email: pool.email ?? "",
      website: pool.website ?? "",
      phone: pool.phone ?? "",
      terms: additionalTerms("pool", edit.terms),
      imageUrl: edit.imageUrl ?? "",
      bannerUrl: edit.bannerUrl ?? "",
      locationName: edit.locationName ?? "",
      latitude: edit.geoLat === null ? "" : String(edit.geoLat),
      longitude: edit.geoLng === null ? "" : String(edit.geoLng),
      tags: edit.tags ?? [],
    },
    // Both, matching the publish form. On submit alone a rejected field blocks
    // the save with nothing on screen to say which one — the operator clicks
    // Save and watches nothing happen.
    validators: { onChange: profileSchema, onSubmit: profileSchema },
    onSubmit: async ({ value }) => {
      try {
        const clearContactFields = (["email", "website", "phone"] as const).filter(
          (field) => Boolean(pool[field]?.trim()) && value[field].trim() === "",
        );
        if (!policy.current.ready) return;
        const listingPolicyVersion = policy.current.version;
        const saved = await update.mutateAsync({
          ...(pool.listingEditVersion ? { listingEditVersion: pool.listingEditVersion } : {}),
          ...(proposed?.name && proposed.name !== pool.name
            ? { displayName: proposed.name === pool.contractName ? "" : proposed.name }
            : {}),
          ...(listingPolicyVersion ? { listingPolicyVersion } : {}),
          description: value.description,
          unitOfAccount: value.unitOfAccount,
          email: value.email,
          website: value.website,
          phone: value.phone,
          ...(clearContactFields.length > 0 ? { clearContactFields } : {}),
          terms: termsForUpdate("pool", edit.terms, value.terms),
          // Unlike every other field here, these preserve on omission — so they
          // are sent only when the operator changed one. "" is how this endpoint
          // removes an image; omitting it would leave the stored one in place.
          ...(value.imageUrl === (pool.imageUrl ?? "") ? {} : { imageUrl: value.imageUrl }),
          ...(value.bannerUrl === (pool.bannerUrl ?? "") ? {} : { bannerUrl: value.bannerUrl }),
          locationName: value.locationName,
          // Sent as a pair or not at all, which is the rule the database holds.
          geoLat: value.latitude === "" ? null : Number(value.latitude),
          geoLng: value.longitude === "" ? null : Number(value.longitude),
          tags: value.tags,
        });
        toast.success(
          saved?.submittedEditVersion
            ? "Changes submitted for listing review."
            : "Pool record updated.",
        );
        onClose();
      } catch (error) {
        policy.current.refresh();
        toast.error(error instanceof Error ? error.message : "Could not save the changes.");
      }
    },
  });

  const latitude = useStore(form.store, (state) => state.values.latitude);
  const longitude = useStore(form.store, (state) => state.values.longitude);
  const lat = latitude === "" ? null : Number(latitude);
  const lng = longitude === "" ? null : Number(longitude);
  const needsPolicy = Boolean(
    open &&
    viewer &&
    ((lat === null && lng === null) ||
      (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng))),
  );
  const preview = useQuery({
    ...poolListingPreviewQueryOptions(clcApi.regions, viewer, lat, lng, {
      poolAddress: pool.address,
    }),
    enabled: needsPolicy,
  });
  const staleDraft =
    preview.data !== undefined && preview.data.editVersion !== pool.listingEditVersion;
  policy.current = {
    ready:
      !needsPolicy ||
      Boolean(preview.data && !preview.isFetching && !preview.isError && !staleDraft),
    version: preview.data?.policyVersion,
    refresh: () => {
      if (needsPolicy) void preview.refetch();
    },
  };

  /**
   * Closing with unsaved edits asks first. A save in flight is left alone:
   * cancelling mid-request would leave the operator unsure whether it landed.
   */
  function requestClose() {
    if (update.isPending) return;
    if (form.state.isDirty && !window.confirm("Discard unsaved changes?")) return;
    form.reset();
    onClose();
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) requestClose();
      }}
    >
      <SheetContent className="w-full bg-card shadow-none data-[side=right]:sm:max-w-[32rem]">
        <SheetHeader className="border-b border-border">
          <SheetTitle>Edit pool record</SheetTitle>
          <SheetDescription>{pool.name}</SheetDescription>
        </SheetHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
            <form.Field name="description">
              {(field) => (
                <Field
                  htmlFor={field.name}
                  label="Description"
                  error={getFieldError(field.state.meta.errors)}
                >
                  <Textarea
                    id={field.name}
                    rows={3}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                </Field>
              )}
            </form.Field>

            <form.Field name="unitOfAccount">
              {(field) => (
                <Field
                  htmlFor={field.name}
                  label="Unit of account"
                  error={getFieldError(field.state.meta.errors)}
                >
                  <UnitOfAccountCombobox
                    id={field.name}
                    value={field.state.value}
                    onValueChange={field.handleChange}
                    disabled={pool.quoterType === "oracle"}
                  />
                  {pool.quoterType === "oracle" ? (
                    <p className="text-muted-foreground text-xs">
                      The unit of account is fixed by this pool's deployed oracle.
                    </p>
                  ) : null}
                </Field>
              )}
            </form.Field>

            <div className="flex flex-col gap-4 border-t border-border pt-4">
              <SectionLabel>Contact</SectionLabel>
              <PublicDisclosureNote kind="contact" />

              <form.Field name="email">
                {(field) => (
                  <Field
                    htmlFor={field.name}
                    label="Email address"
                    error={getFieldError(field.state.meta.errors)}
                  >
                    <Input
                      id={field.name}
                      type="email"
                      inputMode="email"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                    />
                  </Field>
                )}
              </form.Field>

              <form.Field name="phone">
                {(field) => (
                  <Field
                    htmlFor={field.name}
                    label="Phone number"
                    error={getFieldError(field.state.meta.errors)}
                  >
                    <Input
                      id={field.name}
                      inputMode="tel"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                      className="font-data"
                    />
                  </Field>
                )}
              </form.Field>

              <form.Field name="website">
                {(field) => (
                  <Field
                    htmlFor={field.name}
                    label="Website"
                    error={getFieldError(field.state.meta.errors)}
                  >
                    <Input
                      id={field.name}
                      inputMode="url"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => field.handleChange(event.target.value)}
                    />
                  </Field>
                )}
              </form.Field>

              <form.Field name="terms" validators={termsValidators(mode)}>
                {(field) => (
                  <Field
                    htmlFor={field.name}
                    label="Additional Terms and Conditions (optional)"
                    error={getFieldError(field.state.meta.errors)}
                  >
                    <AdditionalTermsInput
                      kind="pool"
                      mode={mode}
                      onModeChange={setMode}
                      id={field.name}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      invalid={field.state.meta.isTouched && field.state.meta.errors.length > 0}
                    />
                  </Field>
                )}
              </form.Field>
            </div>

            {isStorageConfigured ? (
              <div className="border-border flex flex-col gap-4 border-t pt-4">
                <SectionLabel>Images</SectionLabel>
                <form.Field name="imageUrl">
                  {(field) => (
                    <ImageUploadField
                      label="Logo"
                      purpose="pool.image"
                      value={field.state.value === "" ? null : field.state.value}
                      onChange={(url) => field.handleChange(url ?? "")}
                      disabled={update.isPending}
                    />
                  )}
                </form.Field>
                <form.Field name="bannerUrl">
                  {(field) => (
                    <ImageUploadField
                      label="Banner"
                      purpose="pool.banner"
                      value={field.state.value === "" ? null : field.state.value}
                      onChange={(url) => field.handleChange(url ?? "")}
                      disabled={update.isPending}
                    />
                  )}
                </form.Field>
              </div>
            ) : null}

            <div className="border-border flex flex-col gap-4 border-t pt-4">
              <SectionLabel>Location</SectionLabel>
              <PublicDisclosureNote kind="location" />
              <form.Field name="locationName">
                {(nameField) => (
                  <form.Field name="latitude">
                    {(latitudeField) => (
                      <form.Field name="longitude">
                        {(longitudeField) => (
                          <LocationField
                            name={nameField.state.value}
                            latitude={latitudeField.state.value}
                            longitude={longitudeField.state.value}
                            nameError={getFieldError(nameField.state.meta.errors)}
                            coordinateError={getFieldError(latitudeField.state.meta.errors)}
                            onNameChange={nameField.handleChange}
                            onNameBlur={nameField.handleBlur}
                            onCoordinatesChange={(nextLatitude, nextLongitude) => {
                              latitudeField.handleChange(nextLatitude);
                              longitudeField.handleChange(nextLongitude);
                            }}
                          />
                        )}
                      </form.Field>
                    )}
                  </form.Field>
                )}
              </form.Field>
            </div>

            <div className="flex flex-col gap-4 border-t border-border pt-4">
              <SectionLabel>Tags</SectionLabel>
              <form.Field name="tags">
                {(field) => (
                  <Field
                    htmlFor="pool-tags"
                    label="Pool tags"
                    error={getFieldError(field.state.meta.errors)}
                  >
                    {tokenTags.isPending ? (
                      <p className="text-sm text-muted-foreground">Loading tags…</p>
                    ) : tokenTags.isError ? (
                      <p className="text-sm text-destructive">Could not load the tag list.</p>
                    ) : (
                      <TagCombobox
                        items={tokenTags.data ?? []}
                        value={field.state.value}
                        onValueChange={field.handleChange}
                        searchLabel="Search pool tags"
                        selectedLabel="Selected pool tags"
                        listLabel="Pool tags"
                        placeholder="Search tags"
                        removeLabel={(tag) => `Remove ${tag}`}
                      />
                    )}
                  </Field>
                )}
              </form.Field>
            </div>
          </div>

          {staleDraft ? (
            <p role="status" className="p-4 text-sm">
              The proposal changed. Close and reopen the editor to see the latest version.
            </p>
          ) : needsPolicy && !policy.current.ready ? (
            <div
              role={preview.isError ? "alert" : "status"}
              className="space-y-2 border border-border bg-card p-4 text-sm"
            >
              <p>
                {preview.isError
                  ? "Couldn’t check listing requirements."
                  : "Checking listing requirements…"}
              </p>
              {preview.isError ? (
                <Button type="button" variant="outline" onClick={() => void preview.refetch()}>
                  Retry
                </Button>
              ) : null}
            </div>
          ) : preview.data?.policy === "requiresApproval" ? (
            <p role="status" className="border border-border bg-card p-4 text-sm">
              Changes to this Pool’s public listing may need approval.
              {pool.active !== false && !isUnlisted(pool.listingStatus)
                ? " The current listing stays visible during review."
                : ""}
            </p>
          ) : null}
          <div className="sticky bottom-0 flex justify-end gap-2 border-t border-border bg-card p-4">
            <Button type="button" variant="ghost" onClick={requestClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={update.isPending || !policy.current.ready}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/**
 * `htmlFor` is passed rather than inferred: one of these fields wraps a combobox
 * whose id belongs to an input inside it, and a Label with no target leaves the
 * control with no accessible name at all.
 */
function Field({
  htmlFor,
  label,
  hint,
  error,
  children,
}: {
  htmlFor: string;
  label: string;
  hint?: string;
  error: string | null;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && !error ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
