import type { Offering } from "@clc/api/features/offerings/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

/**
 * Saving an offering across the phone/desktop view swap. The phone sheet and
 * the desktop dialog both save through `useOfferingForm`; a write still in
 * flight when the sheet unmounts must keep the dialog's Save busy, or a second
 * press writes the offering twice.
 */
const VOUCHER = "0x2222222222222222222222222222222222222222";
const OFFERING = {
  id: "41",
  sourceId: null,
  voucherId: "9",
  voucherAddress: VOUCHER,
  voucherName: "Malii",
  voucherSymbol: "MALII",
  voucherUoa: "KES",
  priceInUnitOfAccount: null,
  voucherDecimals: 6,
  sellerAddress: "0x1111111111111111111111111111111111111111",
  name: "Fresh maize",
  description: "Picked this week",
  quantity: "1",
  unit: "kg",
  unitLabel: "kg",
  frequency: null,
  pricePerUnit: "50",
  available: true,
  locationName: null,
  geoLat: null,
  geoLng: null,
  imageUrl: null,
  tags: [],
} as Offering;

const mocks = vi.hoisted(() => ({ update: vi.fn(), tags: ["Food"] as string[] | undefined }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("#/lib/api/offerings", () => ({
  offeringsClient: {
    createVoucherOffering: vi.fn(),
    updateVoucherOffering: mocks.update,
    deleteVoucherOffering: vi.fn(),
  },
}));
vi.mock("#/hooks/use-vocabulary", () => ({
  useOfferingUnits: () => ({ data: ["kg", "item"] }),
}));
vi.mock("#/hooks/use-deployment", () => ({
  tokenTagsQueryKey: ["deployments", "token-tags"],
  useTokenTags: () => ({ data: mocks.tags }),
}));
vi.mock("#/lib/api/storage", () => ({ isStorageConfigured: false }));
vi.mock("#/hooks/use-resource-usage", () => ({
  useResourceUsage: () => ({
    data: undefined,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
// The desktop list around the dialog is not under test: it holds the edit open.
vi.mock("#/features/vouchers/hooks/use-voucher-offerings-manager", () => ({
  useVoucherOfferingsManager: () => ({
    isOwner: true,
    canEdit: true,
    usage: { data: undefined, isPending: false, isError: false, isFetching: false },
    query: {
      data: { pages: [{ offerings: [] }] },
      isPending: false,
      isError: false,
      isSuccess: true,
      hasNextPage: false,
    },
    editor: { kind: "edit", offering: OFFERING },
    setEditor: vi.fn(),
    canCreate: true,
    deletingID: null,
    requestDelete: vi.fn(),
    defaultImageUrl: null,
  }),
}));

import { OfferingEditorSheet } from "#/components/vouchers/offering-editor-sheet";
import { VoucherOfferingsDesk } from "#/desktop/vouchers/detail/voucher-offerings";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tags = ["Food"];
});

describe("Editing an offering across a phone/desktop view switch", () => {
  it("keeps a desktop price draft intact while the Voucher currency loads", async () => {
    const client = new QueryClient();
    const editor = (voucherUoa: string | null) => (
      <QueryClientProvider client={client}>
        <VoucherOfferingsDesk
          address={VOUCHER}
          voucherUoa={voucherUoa}
          ownerAddress={OFFERING.sellerAddress}
          layout="page"
        />
      </QueryClientProvider>
    );
    const page = render(editor(null));
    fireEvent.change(await screen.findByLabelText("Price"), { target: { value: "From 100" } });
    page.rerender(editor("BTN"));
    expect((screen.getByLabelText("Price (BTN)") as HTMLInputElement).value).toBe("From 100");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("saves a price range and custom sales unit together on desktop", async () => {
    mocks.update.mockResolvedValueOnce(OFFERING);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <VoucherOfferingsDesk
          address={VOUCHER}
          voucherUoa="KES"
          ownerAddress={OFFERING.sellerAddress}
          layout="page"
        />
      </QueryClientProvider>,
    );
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Price (KES)"), { target: { value: "100–200" } });
    const unit = dialog.getByRole("combobox", { name: "Per" });
    fireEvent.focus(unit);
    fireEvent.change(unit, { target: { value: "produce crate" } });
    fireEvent.click(dialog.getByRole("button", { name: "Use “Produce Crate”" }));
    fireEvent.click(dialog.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledExactlyOnceWith(
        VOUCHER,
        OFFERING.id,
        expect.objectContaining({ pricePerUnit: "100–200", unit: "Produce Crate" }),
      ),
    );
  });

  it("keeps a range intact when the Voucher's unit changes while editing", async () => {
    const client = new QueryClient();
    const editor = { kind: "edit" as const, offering: OFFERING };
    const view = (voucherUoa: string) => (
      <QueryClientProvider client={client}>
        <OfferingEditorSheet
          editor={editor}
          voucherAddress={VOUCHER}
          voucherUoa={voucherUoa}
          defaultImageUrl={null}
          onClose={vi.fn()}
        />
      </QueryClientProvider>
    );
    const page = render(view("BTN"));
    const price = (await screen.findByLabelText("Price (BTN)")) as HTMLInputElement;
    expect(price.value).toBe("50");
    fireEvent.change(price, { target: { value: "100–200" } });
    page.rerender(view("USD"));
    expect((screen.getByLabelText("Price (USD)") as HTMLInputElement).value).toBe("100–200");
  });

  it("keeps the original price without fabricating a currency when the unit is missing", async () => {
    mocks.update.mockResolvedValue(OFFERING);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OfferingEditorSheet
          editor={{ kind: "edit", offering: { ...OFFERING, voucherUoa: null } }}
          voucherAddress={VOUCHER}
          voucherUoa={null}
          defaultImageUrl={null}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByLabelText("Price")).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    const submitted = mocks.update.mock.calls[0]?.[2];
    expect(submitted).toMatchObject({ pricePerUnit: "50" });
    expect(submitted).not.toHaveProperty("voucherUoa");
  });

  it("submits empty tags when the last category is explicitly removed", async () => {
    mocks.update.mockResolvedValue(OFFERING);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OfferingEditorSheet
          editor={{ kind: "edit", offering: { ...OFFERING, tags: ["Food"] } }}
          voucherAddress={VOUCHER}
          voucherUoa={"KES"}
          defaultImageUrl={null}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Remove Food" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith(
        VOUCHER,
        OFFERING.id,
        expect.objectContaining({ pricePerUnit: "50", tags: [] }),
      ),
    );
  });

  it("keeps saved categories editable without suggestions and shows the limit before saving", async () => {
    mocks.tags = undefined;
    const tags = [
      "Food",
      "Agriculture",
      "Education",
      "Transport",
      "Health",
      "Construction",
      "Clothing",
      "Repair",
      "Software",
      "Livestock",
      "Seeds",
      "Farming",
    ];
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OfferingEditorSheet
          editor={{ kind: "edit", offering: { ...OFFERING, tags } }}
          voucherAddress={VOUCHER}
          voucherUoa={"KES"}
          defaultImageUrl={null}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByRole("button", { name: "Remove Food" })).toBeTruthy();
    const search = sheet.getByRole("combobox", { name: "Search or add tags" });
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: "compost" } });
    fireEvent.click(sheet.getByRole("button", { name: "Add “Compost”" }));
    fireEvent.click(sheet.getByRole("button", { name: "Save changes" }));
    expect(await sheet.findByText("Choose at most 12 tags")).toBeTruthy();
    expect(mocks.update).not.toHaveBeenCalled();

    mocks.update.mockResolvedValueOnce(OFFERING);
    fireEvent.click(sheet.getByRole("button", { name: "Remove Food" }));
    fireEvent.click(sheet.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledExactlyOnceWith(
        VOUCHER,
        OFFERING.id,
        expect.objectContaining({ tags: [...tags.slice(1), "Compost"] }),
      ),
    );
  });

  it("keeps Save busy in the other view while the first press is still saving", async () => {
    const saved = deferred<Offering>();
    mocks.update.mockReturnValue(saved.promise);
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const withClient = (ui: ReactNode) => (
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    );

    const phone = render(
      withClient(
        <OfferingEditorSheet
          editor={{ kind: "edit", offering: OFFERING }}
          voucherAddress={VOUCHER}
          voucherUoa={"KES"}
          defaultImageUrl={null}
          onClose={vi.fn()}
        />,
      ),
    );
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    expect(mocks.update.mock.calls[0]?.[2]).not.toHaveProperty("tags");
    phone.unmount();

    render(
      withClient(
        <VoucherOfferingsDesk
          address={VOUCHER}
          voucherUoa="KES"
          ownerAddress={OFFERING.sellerAddress}
          layout="page"
        />,
      ),
    );

    const dialog = await screen.findByRole("dialog");
    const saving = within(dialog).getByRole("button", { name: "Saving…" }) as HTMLButtonElement;
    expect(saving.getAttribute("aria-busy")).toBe("true");
    expect(saving.disabled).toBe(true);

    await act(async () => saved.resolve(OFFERING));

    const save = await within(dialog).findByRole("button", { name: "Save changes" });
    expect(save.getAttribute("aria-busy")).toBeNull();
    expect((save as HTMLButtonElement).disabled).toBe(false);
    expect(mocks.update).toHaveBeenCalledTimes(1);
  });
});
