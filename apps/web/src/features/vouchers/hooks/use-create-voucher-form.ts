import { additionalTerms } from "@clc/core/lib/terms";
import { BackendApiError, formatBackendApiError } from "@clc/api/client/errors";
import type { LocationInput } from "@clc/core/features/location/logic";
import type { MarkerColor, MarkerIcon } from "@clc/core/features/markers/logic";
import { profilePrefill } from "@clc/core/features/signup/prefill";
import type { VoucherPrefill } from "@clc/core/features/vouchers/prefill";
import { imageImportUploadId } from "@clc/api/features/images/client";
import { isVoucherDisplaySymbolConflict } from "@clc/api/features/symbols/client";
import {
  toVoucherDeployPayload,
  type VoucherUnit,
  voucherCreateSchema,
  voucherDescriptionSchema,
  voucherNameSchema,
} from "@clc/core/features/vouchers/logic";
import { voucherTermsMode, type VoucherTermsMode } from "@clc/core/features/vouchers/terms";
import { isHttpUrl } from "@clc/core/lib/contact";
import { useForm, useStore } from "@clc/core/lib/forms";
import { useLingui } from "@lingui/react/macro";
import { useIsMutating } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getAddress } from "viem";
import { useConnection } from "wagmi";

import { useVoucherListingPreview } from "#/components/regions/pool-listing-preview";
import { useAuthProfile } from "#/features/auth/hooks/use-profile";
import { type PendingImageImport, useImageImport } from "#/features/images/use-image-import";
import {
  deployVoucherMutationKey,
  useDeployVoucher,
} from "#/features/vouchers/hooks/use-voucher-deployment";
import { useVoucherCreateDraft } from "#/features/vouchers/state/voucher-create-draft";
import { useTokenTags } from "#/hooks/use-deployment";
import { useNameAvailabilityValidator } from "#/hooks/use-name-availability";
import { useResourceUsage } from "#/hooks/use-resource-usage";
import { useSuggestedSymbol } from "#/hooks/use-suggested-symbol";
import { isStorageConfigured } from "#/lib/api/storage";
import { useViewDraft } from "#/lib/view-drafts";
import {
  beginVoucherCreateHistory,
  exitVoucherCreateHistory,
} from "#/lib/navigation/voucher-create-history";

export type VoucherCreateStep = "voucher" | "place" | "review";

type VoucherFormValues = {
  name: string;
  symbol: string;
  price: string;
  unitOfAccount: VoucherUnit;
  description: string;
  voucherType: "standard";
  expiryDate: string;
  decimals: string;
  supply: string;
  location: LocationInput | undefined;
  tags: string[];
  email: string;
  website: string;
  phone: string;
  terms: string;
  /** Form-only choice. The API receives the selected link or written terms. */
  termsMode: VoucherTermsMode;
  iconUrl: string;
  /** Form-only: the icon import a prefill link started, until it lands or is replaced. */
  iconImport: PendingImageImport | null;
  markerIcon: MarkerIcon | null;
  markerColor: MarkerColor | null;
  acceptedTerms: boolean;
};

export const VOUCHER_FORM_DEFAULTS: VoucherFormValues = {
  name: "",
  symbol: "",
  price: "1",
  unitOfAccount: "KES",
  description: "",
  voucherType: "standard",
  expiryDate: "",
  decimals: "6",
  supply: "1000",
  location: undefined,
  tags: [],
  email: "",
  website: "",
  phone: "",
  terms: "",
  termsMode: "url",
  iconUrl: "",
  iconImport: null,
  markerIcon: null,
  markerColor: null,
  acceptedTerms: false,
};

/**
 * Keep completed icon URLs and removals along with the written fields. Local
 * upload previews stay in their view; terms acceptance is asked for afresh.
 */
type VoucherFormDraft = Omit<VoucherFormValues, "iconUrl" | "acceptedTerms"> & {
  iconUrl?: string;
};

function voucherDraftOf(values: VoucherFormValues): VoucherFormDraft {
  const { iconUrl, acceptedTerms: _acceptedTerms, ...fields } = values;
  return iconUrl === "" || isHttpUrl(iconUrl) ? { ...fields, iconUrl } : fields;
}

/**
 * The form a link opens: the defaults with the link's fields over them. The
 * image source becomes a pending import, never an `iconUrl`, and only where the
 * upload fields are rendered.
 */
function voucherFormFromPrefill(prefill: VoucherPrefill): VoucherFormValues {
  const { iconSource, terms, ...fields } = prefill;
  return {
    ...VOUCHER_FORM_DEFAULTS,
    ...fields,
    ...(terms
      ? { terms: additionalTerms("voucher", terms), termsMode: voucherTermsMode(terms) }
      : {}),
    iconImport:
      iconSource && isStorageConfigured
        ? { source: iconSource, uploadId: imageImportUploadId(iconSource) }
        : null,
  };
}

/** Prefill fields folded under "Advanced", which a link opens on arrival. */
const ADVANCED_PREFILL = ["symbol", "price", "unitOfAccount"] as const;

/** The text fields a saved profile can seed, all of which default to "". */
type SeedableTextField = "name" | "email" | "phone" | "website" | "description" | "iconUrl";

const DETAIL_FIELDS = ["name", "symbol", "price", "supply", "description"] as const;
/** Detail fields folded under "Advanced"; an error there has to unfold it to be seen. */
const ADVANCED_FIELDS = ["symbol", "price", "unitOfAccount"] as const;
const PLACE_FIELDS = ["location", "email", "website", "phone", "terms", "iconUrl"] as const;

/**
 * The voucher creation form and its three-step machine, shared by the phone
 * flow and the desktop wizard. The caller renders the fields; this owns the
 * values, the profile prefill, step guards, symbol suggestion and publishing.
 *
 * `revealAdvanced` is called when Next is refused for a field the caller keeps
 * inside a disclosure, so the caller can open it.
 */
export function useCreateVoucherForm({
  step,
  prefill,
  revealAdvanced,
}: {
  step: VoucherCreateStep;
  /** A v1 link's fields, read by the route. Applied on the first step only. */
  prefill?: VoucherPrefill | null;
  revealAdvanced?: () => void;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const router = useRouter();
  const { address } = useConnection();
  const deployVoucher = useDeployVoucher();
  // A publish outlives the view that started it: after a phone/desktop swap the
  // other view's press would deploy the same voucher a second time.
  const inFlight = useIsMutating({ mutationKey: deployVoucherMutationKey }) > 0;
  const usage = useResourceUsage();
  const tagsQuery = useTokenTags();
  const profileQuery = useAuthProfile();
  const storedDraft = useVoucherCreateDraft((state) => state.draft);
  const setDraft = useVoucherCreateDraft((state) => state.setDraft);
  const clearDraft = useVoucherCreateDraft((state) => state.clearDraft);
  const viewDraft = useViewDraft<VoucherFormDraft>({ scope: "voucher-create", account: address });
  const restored = viewDraft.restored;
  // Seeding order: a view draft (the newest typing), then a link, then a retry
  // snapshot, then the profile, then defaults. A link is read once, at mount,
  // and only on the first step: a later step reached with one was sent back.
  const [linked] = useState(() => (!restored && step === "voucher" && prefill ? prefill : null));
  // A link opened on purpose replaces whatever a failed publish left behind.
  const draft = linked ? null : storedDraft;
  const hasPrefilledProfile = useRef(false);
  const [symbolError, setSymbolError] = useState<string>();
  const suggestedSymbol = useSuggestedSymbol({
    kind: "voucher",
    initialSymbol: restored?.symbol ?? linked?.symbol ?? draft?.symbol ?? "",
    scope: "display",
  });

  function reportSymbolConflict() {
    setSymbolError(t`That symbol is already in use.`);
    revealAdvanced?.();
    void navigate({ to: "/vouchers/create/$step", params: { step: "voucher" } });
  }
  const checkNameAvailable = useNameAvailabilityValidator("voucher");
  const [iconBusy, setIconBusy] = useState(false);
  const [advancing, setAdvancing] = useState(false);

  const [pristine] = useState<VoucherFormValues>(() =>
    linked
      ? voucherFormFromPrefill(linked)
      : draft
        ? {
            ...draft,
            voucherType: "standard",
            expiryDate: "",
            decimals: "6",
            iconUrl: draft.iconUrl ?? "",
            iconImport: null,
            terms: additionalTerms("voucher", draft.terms),
            termsMode: voucherTermsMode(draft.terms),
            acceptedTerms: false,
          }
        : VOUCHER_FORM_DEFAULTS,
  );
  // What the view-draft bridge compares against: the form without the link. A
  // prefilled form differs from it from its first render, so a layout switch
  // after Next has dropped the params still carries it.
  const [baseline] = useState(() => (linked ? VOUCHER_FORM_DEFAULTS : pristine));
  const review = useRef<ReturnType<typeof useVoucherListingPreview> | null>(null);
  const form = useForm({
    // A draft carried over a view swap is newer than a retry snapshot: it holds
    // what was typed since, so it goes on top.
    defaultValues: restored
      ? ({
          ...pristine,
          ...restored,
          terms: additionalTerms("voucher", restored.terms),
          termsMode: restored.termsMode === "text" ? "text" : "url",
          acceptedTerms: false,
        } satisfies VoucherFormValues)
      : pristine,
    validators: {
      // A function rather than the schema itself: the form carries `termsMode`,
      // which the schema neither knows nor needs, so the two types differ.
      onSubmit: ({ value }) => {
        const result = voucherCreateSchema.safeParse(value);
        if (result.success) return undefined;
        const fields: Record<string, string> = {};
        for (const issue of result.error.issues) {
          const key = issue.path.map(String).join(".");
          if (key !== "" && !(key in fields)) fields[key] = issue.message;
        }
        return { fields };
      },
    },
    onSubmit: async ({ value }) => {
      if (inFlight || usage.isError || !usage.data?.vouchers.canCreate) return;
      if (value.iconImport !== null) return;
      if (!address) {
        toast.error(t`Connect your wallet before publishing.`);
        return;
      }
      const currentListing = review.current;
      if (currentListing?.required && !currentListing.ready) return;
      // A layout change keeps this entry. Leaving the form ends this visit,
      // even if a validation or deployment response is still in flight.
      const entry = router.history.location;
      const check = await suggestedSymbol.confirm(value.name, value.symbol.trim());
      if (router.history.location !== entry) return;
      if (!check.ok) {
        reportSymbolConflict();
        return;
      }
      if (check.symbol !== value.symbol) {
        form.setFieldValue("symbol", check.symbol);
        toast.info(t`Symbol was taken, using ${check.symbol} instead.`);
      }
      const parsed = voucherCreateSchema.parse({
        ...value,
        symbol: check.symbol,
        voucherType: "standard",
        expiryDate: "",
        decimals: "6",
      });
      setDraft(parsed);
      const listingPolicyVersion = currentListing?.query.data?.policyVersion;
      try {
        const result = await deployVoucher.mutateAsync({
          ...toVoucherDeployPayload(parsed, getAddress(address)),
          displaySymbol: parsed.symbol,
          ...(listingPolicyVersion ? { listingPolicyVersion } : {}),
        });
        if (router.history.location !== entry) return;
        viewDraft.clear();
        // The opening supply rides along in the URL so the receipt can mint it
        // as soon as the contract confirms, even after a reload loses the draft.
        exitVoucherCreateHistory({
          history: router.history,
          destination: `/vouchers/create/receipt?trackingId=${encodeURIComponent(result.trackingId)}&mintAmount=${encodeURIComponent(parsed.supply.trim())}`,
        });
      } catch (error) {
        if (router.history.location !== entry) return;
        if (error instanceof BackendApiError && error.code === "LISTING_POLICY_CHANGED") {
          toast.info(t`The listing requirement changed. Review it and try again.`);
          void currentListing?.query.refetch();
          return;
        }
        // The availability check is advisory, so a name free when the user left
        // step 1 can be taken by the time they publish. Say which field is
        // wrong and put them back in front of it rather than leaving a raw
        // error code under a review screen they cannot act on.
        if (error instanceof BackendApiError && error.code === "E11") {
          toast.error(t`Limit reached. Ask an administrator to increase your allowance.`);
          return;
        }
        if (isVoucherDisplaySymbolConflict(error)) {
          reportSymbolConflict();
          return;
        }
        if (error instanceof BackendApiError && error.kind === "conflict") {
          toast.error(t`That voucher name was taken while you were filling this in.`);
          void navigate({ to: "/vouchers/create/$step", params: { step: "voucher" } });
          void form.validateField("name", "submit");
          return;
        }
        toast.error(
          error instanceof BackendApiError
            ? formatBackendApiError(error)
            : error instanceof Error
              ? error.message
              : t`Couldn't publish your voucher.`,
        );
      }
    },
  });
  const listingPlace = useStore(form.store, (state) => state.values.location);
  const listing = useVoucherListingPreview(address ?? "", listingPlace, step === "review");
  review.current = listing;

  // Everything the issuer already told us about themselves during onboarding is
  // the same thing this form asks for again, so it starts filled in. Only an
  // untouched field still holding its default is seeded — a retry draft, or a
  // value the issuer has typed over, always wins.
  useEffect(() => {
    const profile = profileQuery.data;
    // A draft from the other view already holds what was typed, or left empty.
    if (hasPrefilledProfile.current || !profile || draft || restored) return;
    hasPrefilledProfile.current = true;

    const prefill = profilePrefill(profile);
    // The profile fills gaps only: anything the link set is the link's, even a
    // value equal to the default.
    const fromLink = new Set<string>(Object.keys(linked ?? {}));
    if (linked?.iconSource) fromLink.add("iconUrl");

    function seedText(name: SeedableTextField, value: string) {
      if (!value || fromLink.has(name)) return;
      if (form.getFieldMeta(name)?.isTouched) return;
      if (form.getFieldValue(name) !== "") return;
      form.setFieldValue(name, value, { dontUpdateMeta: true });
    }

    seedText("email", prefill.email);
    seedText("phone", prefill.phone);
    seedText("website", prefill.website);
    seedText("name", prefill.name ? `${prefill.name} Voucher` : "");
    // The bio is free text with no minimum, so it only becomes a description
    // when it would pass as one.
    if (voucherDescriptionSchema.safeParse(prefill.description).success) {
      seedText("description", prefill.description);
    }
    // Only where the upload fields are rendered: seeding a hidden field would
    // attach a photo the issuer was never shown.
    if (isStorageConfigured) seedText("iconUrl", prefill.imageUrl);

    if (
      prefill.unitOfAccount &&
      !fromLink.has("unitOfAccount") &&
      !form.getFieldMeta("unitOfAccount")?.isTouched &&
      form.getFieldValue("unitOfAccount") === VOUCHER_FORM_DEFAULTS.unitOfAccount
    ) {
      form.setFieldValue("unitOfAccount", prefill.unitOfAccount, { dontUpdateMeta: true });
    }

    if (
      prefill.location &&
      !fromLink.has("location") &&
      !form.getFieldMeta("location")?.isTouched &&
      form.getFieldValue("location") === undefined
    ) {
      form.setFieldValue("location", prefill.location, { dontUpdateMeta: true });
    }
  }, [draft, form, linked, profileQuery.data, restored]);

  // Once, when the link is consumed: publishing writes a fresh snapshot while
  // `linked` is still set, and that one must survive a failed deploy.
  useEffect(() => {
    if (linked) clearDraft();
  }, [clearDraft, linked]);

  // Keep the typed fields for a phone/desktop view swap while they differ from
  // how the form opened; forget them when they are back to that.
  const { save: saveViewDraft, clear: clearViewDraft } = viewDraft;
  useEffect(() => {
    const opened = JSON.stringify(voucherDraftOf(baseline));
    let seen: unknown;
    const sync = () => {
      const { values } = form.store.state;
      // Submitting and validating also touch the store; only a changed value
      // may write, or a cleared draft would come straight back.
      if (values === seen) return;
      seen = values;
      const fields = voucherDraftOf(values);
      if (JSON.stringify(fields) === opened) clearViewDraft();
      else saveViewDraft(fields);
    };
    sync();
    const subscription = form.store.subscribe(sync);
    return () => subscription.unsubscribe();
  }, [baseline, clearViewDraft, form, saveViewDraft]);

  useEffect(() => {
    // Advanced is a fold each view keeps for itself; a draft carried over a view
    // swap may hold values inside it, so open it, once, on arrival.
    if (restored || ADVANCED_PREFILL.some((field) => linked?.[field] !== undefined)) {
      revealAdvanced?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  useEffect(() => {
    if (step === "voucher") beginVoucherCreateHistory(router.history);
  }, [router.history, step]);

  useEffect(() => {
    if (step === "voucher") return;
    if (voucherNameSchema.safeParse(form.getFieldValue("name")).success) return;
    void navigate({
      to: "/vouchers/create/$step",
      params: { step: "voucher" },
      replace: true,
    });
  }, [form, navigate, step]);

  const iconImport = useStore(form.store, (state) => state.values.iconImport);
  const [iconImportFailed, setIconImportFailed] = useState(false);
  useImageImport({
    purpose: "voucher.icon",
    pending: iconImport,
    onImported: (url) => {
      form.setFieldValue("iconUrl", url, { dontUpdateMeta: true });
      form.setFieldValue("iconImport", null, { dontUpdateMeta: true });
    },
    onFailed: () => {
      form.setFieldValue("iconImport", null, { dontUpdateMeta: true });
      setIconImportFailed(true);
    },
  });

  /** The person's own choice of icon wins over an import still running. */
  function changeIcon(url: string | null) {
    form.setFieldValue("iconImport", null);
    setIconImportFailed(false);
    form.setFieldValue("iconUrl", url ?? "");
  }

  /** The upload field's own busy state; an upload starting also drops a running import. */
  function reportIconBusy(busy: boolean) {
    setIconBusy(busy);
    if (!busy) return;
    if (form.getFieldValue("iconImport") !== null) form.setFieldValue("iconImport", null);
    setIconImportFailed(false);
  }

  /** An upload or an import is still to land; Next and publish wait on both. */
  const iconPending = iconBusy || iconImport !== null;

  async function fieldsAreValid(fields: readonly (keyof VoucherFormValues)[]) {
    const results = await Promise.all(
      fields.map((field) => Promise.resolve(form.validateField(field, "submit"))),
    );
    return results.every((errors) => errors.length === 0);
  }

  /**
   * Writes the derived symbol into the still-empty field.
   *
   * Called both when "Advanced" unfolds and on the way out of the step: the
   * field is only ever looked at from inside the disclosure, so a suggestion
   * that arrives at Next is one the user never sees being made.
   */
  async function fillSuggestedSymbol() {
    if (form.getFieldValue("symbol") !== "") return;
    const symbol = await suggestedSymbol.suggest(form.getFieldValue("name"));
    if (symbol) form.setFieldValue("symbol", symbol);
  }

  /** The name field's blur: suggest a symbol from the name just typed. */
  function suggestSymbolFor(name: string) {
    void suggestedSymbol.suggest(name).then((symbol) => {
      if (symbol !== undefined) form.setFieldValue("symbol", symbol);
    });
  }

  async function goToPlace() {
    // The symbol lookup and the name check reach the backend, so Next waits
    // visibly rather than looking dead.
    setAdvancing(true);
    try {
      // Blur may not have fired, or its lookup may still be in flight.
      await fillSuggestedSymbol();
      if (!(await fieldsAreValid(DETAIL_FIELDS))) {
        if (ADVANCED_FIELDS.some((field) => (form.getFieldMeta(field)?.errors.length ?? 0) > 0)) {
          revealAdvanced?.();
        }
        return;
      }
    } finally {
      setAdvancing(false);
    }
    void navigate({ to: "/vouchers/create/$step", params: { step: "place" } });
  }

  async function goToReview() {
    if (iconPending) return;
    if (!(await fieldsAreValid(PLACE_FIELDS))) return;
    void navigate({ to: "/vouchers/create/$step", params: { step: "review" } });
  }

  return {
    form,
    listing,
    usage,
    /** The issuer may not create another voucher, or usage could not be read. */
    blocked: usage.isError || !usage.data?.vouchers.canCreate,
    /** A publish is in flight, from this view or the one it replaced. */
    inFlight,
    tagsQuery,
    profile: profileQuery.data,
    checkNameAvailable,
    symbolError,
    trackSymbol: (symbol: string) => {
      setSymbolError(undefined);
      suggestedSymbol.track(symbol);
    },
    suggestSymbolFor,
    fillSuggestedSymbol,
    /** An icon upload or import is in flight. */
    iconBusy: iconPending,
    changeIcon,
    setIconBusy: reportIconBusy,
    iconImportFailed,
    advancing,
    goToPlace,
    goToReview,
  };
}
