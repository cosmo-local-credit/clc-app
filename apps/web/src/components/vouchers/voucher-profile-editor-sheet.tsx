import type { MarketVoucherDetail } from "@clc/api/features/market/client";
import {
  optionalTermsTextSchema,
  optionalTermsUrlSchema,
  TERMS_TEXT_MAX,
} from "@clc/core/lib/contact";
import { getFieldError } from "@clc/core/lib/forms";
import { Trans, useLingui } from "@lingui/react/macro";

import { PublicContactWarning } from "#/components/public-contact-warning";
import { PublicLocationWarning } from "#/components/public-location-warning";
import { Button } from "#/components/ui/button";
import { Field, FieldError } from "#/components/ui/field";
import { ImageUploadField } from "#/components/ui/image-upload-field";
import { Input } from "#/components/ui/input";
import { LocationPicker } from "#/components/ui/location-picker";
import { MarkdownEditor } from "#/components/ui/markdown-editor";
import { PhoneInputField } from "#/components/ui/phone-input";
import {
  SheetBackdrop,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetPortal,
  SheetRoot,
  SheetTitle,
} from "#/components/ui/sheet";
import { Switch } from "#/components/ui/switch";
import { TagCombobox } from "#/components/ui/tag-combobox";
import { Textarea } from "#/components/ui/textarea";
import { UnitOfAccountCombobox } from "#/components/ui/unit-of-account-combobox";
import { MarkerStylePicker } from "#/components/vouchers/marker-style-picker";
import { isStorageConfigured } from "#/lib/api/storage";
import { translateValidationError } from "#/lib/validation-i18n";

import { useVoucherProfileForm } from "#/features/vouchers/hooks/use-voucher-profile-form";
import { VoucherDisplaySymbolField } from "#/components/vouchers/voucher-display-symbol-field";

/**
 * The owner's edit surface for their voucher's catalog record: every field the
 * create flow asked for, minus the chain facts a redeploy would be needed to
 * change. A bottom sheet over the Info tab, like the offering editor over the
 * Offerings tab, so the saved record lands where it is read.
 */
export function VoucherProfileEditorSheet({
  open,
  voucher,
  onClose,
}: {
  open: boolean;
  voucher: MarketVoucherDetail;
  onClose: () => void;
}) {
  return (
    <SheetRoot
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetPortal>
        <SheetBackdrop />
        <SheetContent>
          <SheetHeader>
            <SheetTitle>
              <Trans>Edit voucher details</Trans>
            </SheetTitle>
          </SheetHeader>
          {/* Mounted only while open so each visit reads the current record:
              TanStack Form takes defaultValues once. */}
          {open ? <VoucherProfileForm voucher={voucher} onClose={onClose} /> : null}
        </SheetContent>
      </SheetPortal>
    </SheetRoot>
  );
}

function VoucherProfileForm({
  voucher,
  onClose,
}: {
  voucher: MarketVoucherDetail;
  onClose: () => void;
}) {
  const { t, i18n } = useLingui();
  const {
    form,
    update,
    tagsQuery,
    iconBusy,
    setIconBusy,
    initialSymbol,
    symbolError,
    setSymbolError,
  } = useVoucherProfileForm(voucher, onClose);

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-2">
        <form.Field name="displayName">
          {(field) => (
            <Field
              label={t`Display name`}
              htmlFor="voucher-display-name"
              error={getFieldError(field.state.meta.errors)}
            >
              <Input
                id="voucher-display-name"
                value={field.state.value}
                maxLength={120}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                aria-invalid={field.state.meta.errors.length > 0}
              />
            </Field>
          )}
        </form.Field>

        {initialSymbol !== undefined ? (
          <form.Field name="displaySymbol">
            {(field) => (
              <VoucherDisplaySymbolField
                value={field.state.value}
                initial={initialSymbol}
                error={symbolError}
                disabled={update.isPending}
                onBlur={field.handleBlur}
                onChange={(value) => {
                  setSymbolError(undefined);
                  field.handleChange(value);
                }}
              />
            )}
          </form.Field>
        ) : null}

        <form.Field name="description">
          {(field) => (
            <Field
              label={t`Voucher Description`}
              htmlFor="voucher-description"
              error={getFieldError(field.state.meta.errors)}
            >
              <Textarea
                id="voucher-description"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                maxLength={500}
                aria-invalid={field.state.meta.errors.length > 0}
              />
            </Field>
          )}
        </form.Field>

        <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-x-2.5 *:row-span-3 *:grid *:grid-rows-subgrid *:items-start">
          <form.Field name="voucherValue">
            {(field) => (
              <Field
                label={t`Value per Voucher`}
                htmlFor="voucher-price"
                error={getFieldError(field.state.meta.errors)}
              >
                <Input
                  id="voucher-price"
                  dir="ltr"
                  inputMode="decimal"
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                  aria-invalid={field.state.meta.errors.length > 0}
                />
              </Field>
            )}
          </form.Field>

          <form.Field name="voucherUoa">
            {(field) => (
              <Field
                label={t`Valued in`}
                htmlFor="voucher-currency"
                error={getFieldError(field.state.meta.errors)}
              >
                <UnitOfAccountCombobox
                  id="voucher-currency"
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  placeholder={t`Search units of account`}
                  emptyMessage={t`No units of account found`}
                />
              </Field>
            )}
          </form.Field>
        </div>

        {isStorageConfigured ? (
          <form.Field name="iconUrl">
            {(field) => (
              <ImageUploadField
                label={t`Logo`}
                hint={t`Optional`}
                purpose="voucher.icon"
                value={field.state.value || null}
                onChange={(url) => field.handleChange(url ?? "")}
                onBusyChange={setIconBusy}
                disabled={update.isPending}
              />
            )}
          </form.Field>
        ) : null}

        <form.Field name="location">
          {(field) => {
            const error = getFieldError(field.state.meta.errors);
            return (
              <LocationPicker
                value={field.state.value}
                onChange={(value) => field.handleChange(value)}
                error={error ? translateValidationError(error, i18n) : undefined}
              />
            );
          }}
        </form.Field>
        <PublicLocationWarning />

        <form.Subscribe selector={(state) => state.values.markerIcon}>
          {(icon) => (
            <div className="border border-border bg-card p-4">
              <MarkerStylePicker
                kind={voucher.kind}
                value={icon}
                onChange={(next) => form.setFieldValue("markerIcon", next)}
                disabled={update.isPending}
              />
            </div>
          )}
        </form.Subscribe>

        <form.Field name="tags">
          {(field) => (
            <div>
              <p className="font-medium text-sm">
                <Trans>Tags</Trans>
              </p>
              {tagsQuery.isPending ? (
                <p className="mt-1.5 text-muted-foreground text-xs">
                  <Trans>Loading tags…</Trans>
                </p>
              ) : null}
              {tagsQuery.isError ? (
                <div className="mt-1.5 flex items-center justify-between gap-3">
                  <p className="text-destructive text-xs">
                    <Trans>Couldn't load voucher tags.</Trans>
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    tap
                    pending={tagsQuery.isFetching}
                    onClick={() => void tagsQuery.refetch()}
                  >
                    <Trans>Retry</Trans>
                  </Button>
                </div>
              ) : null}
              {tagsQuery.data?.length ? (
                <TagCombobox
                  items={tagsQuery.data}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  searchLabel={t`Search voucher tags`}
                  selectedLabel={t`Selected voucher tags`}
                  listLabel={t`Voucher tags`}
                  placeholder={t`Search tags`}
                  removeLabel={(tag) => t`Remove ${tag}`}
                />
              ) : null}
            </div>
          )}
        </form.Field>

        <PublicContactWarning />

        <form.Field name="email">
          {(field) => (
            <Field
              label={t`Contact Email`}
              htmlFor="voucher-email"
              error={getFieldError(field.state.meta.errors)}
            >
              <Input
                id="voucher-email"
                dir="ltr"
                type="email"
                autoComplete="email"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                placeholder="you@example.com"
                aria-invalid={field.state.meta.errors.length > 0}
              />
            </Field>
          )}
        </form.Field>

        <form.Field name="website">
          {(field) => (
            <Field
              label={t`Contact Website`}
              htmlFor="voucher-website"
              error={getFieldError(field.state.meta.errors)}
            >
              <Input
                id="voucher-website"
                dir="ltr"
                type="url"
                inputMode="url"
                autoComplete="url"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                placeholder="https://example.com"
                aria-invalid={field.state.meta.errors.length > 0}
              />
            </Field>
          )}
        </form.Field>

        <form.Field name="phone">
          {(field) => (
            <Field
              label={t`Contact Phone`}
              htmlFor="voucher-phone"
              error={getFieldError(field.state.meta.errors)}
            >
              <PhoneInputField
                id="voucher-phone"
                value={field.state.value}
                onChange={(value) => field.handleChange(value)}
                aria-invalid={field.state.meta.errors.length > 0}
              />
            </Field>
          )}
        </form.Field>

        <form.Field name="termsMode">
          {(modeField) => (
            <div>
              <div className="flex items-center justify-between gap-3">
                <p className="font-medium text-sm">
                  <Trans>Terms</Trans>
                </p>
                <label className="flex items-center gap-2 text-muted-foreground text-xs">
                  <Trans>Write my own</Trans>
                  <Switch
                    checked={modeField.state.value === "text"}
                    onCheckedChange={(checked) => {
                      modeField.handleChange(checked ? "text" : "url");
                      form.setFieldValue("terms", "");
                    }}
                  />
                </label>
              </div>

              {modeField.state.value === "text" ? (
                <form.Field
                  name="terms"
                  validators={{
                    onBlur: optionalTermsTextSchema,
                    onSubmit: optionalTermsTextSchema,
                  }}
                >
                  {(field) => {
                    const error = getFieldError(field.state.meta.errors);
                    return (
                      <div className="mt-1.5">
                        {/* `htmlFor` alone does not name a `contentEditable`,
                            which is not a labelable element, so the editor is
                            pointed back at this label by id. */}
                        <label
                          id="voucher-terms-text-label"
                          htmlFor="voucher-terms-text"
                          className="mb-1.5 block text-muted-foreground text-xs"
                        >
                          <Trans>Shown to anyone holding this voucher</Trans>
                        </label>
                        <MarkdownEditor
                          id="voucher-terms-text"
                          aria-labelledby="voucher-terms-text-label"
                          aria-invalid={field.state.meta.errors.length > 0}
                          maxLength={TERMS_TEXT_MAX}
                          value={field.state.value}
                          onChange={field.handleChange}
                          onBlur={field.handleBlur}
                          placeholder={t`Redeemable at our stall on market days...`}
                        />
                        {error ? <FieldError error={error} /> : null}
                      </div>
                    );
                  }}
                </form.Field>
              ) : (
                <form.Field
                  name="terms"
                  validators={{ onBlur: optionalTermsUrlSchema, onSubmit: optionalTermsUrlSchema }}
                >
                  {(field) => {
                    const error = getFieldError(field.state.meta.errors);
                    return (
                      <div className="mt-1.5">
                        <Input
                          id="voucher-terms-url"
                          dir="ltr"
                          type="url"
                          inputMode="url"
                          autoComplete="url"
                          aria-label={t`Terms URL`}
                          value={field.state.value}
                          onChange={(event) => field.handleChange(event.target.value)}
                          onBlur={field.handleBlur}
                          placeholder="https://example.com/terms"
                          aria-invalid={field.state.meta.errors.length > 0}
                        />
                        {error ? <FieldError error={error} /> : null}
                      </div>
                    );
                  }}
                </form.Field>
              )}
            </div>
          )}
        </form.Field>
      </div>

      <SheetFooter>
        <Button type="submit" tap className="w-full" pending={update.isPending || iconBusy}>
          {iconBusy ? (
            <Trans>Uploading…</Trans>
          ) : update.isPending ? (
            <Trans>Saving…</Trans>
          ) : (
            <Trans>Save changes</Trans>
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          tap
          className="w-full"
          disabled={update.isPending}
          onClick={onClose}
        >
          <Trans>Cancel</Trans>
        </Button>
      </SheetFooter>
    </form>
  );
}
