// Listing preview has its own query lifecycle tests. These flow fixtures
// exercise the existing form paths in an Automatic region.
vi.mock("#/components/regions/pool-listing-preview", () => ({
  usePoolListingPreview: mocks.listingPreview,
  PoolListingPreviewNotice: () => null,
}));

vi.mock("#/components/retirement/retirement-control", () => ({
  RetirementControl: () => <button type="button">Request retirement</button>,
}));
vi.mock("#/features/pools/hooks/use-pool-holdings", () => ({
  usePoolHoldings: () => ({
    holdings: [],
    unit: "KES",
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("#/features/wallet/hooks/use-account-balances", () => ({
  useAllAccountTokens: () => ({ tokens: [], isPending: false, isError: false }),
}));
vi.mock("#/features/ownership/hooks/use-asset-owner", () => ({
  useAssetOwner: (_address: string, owner: string | null) => owner,
}));
import {
  act,
  fireEvent,
  render as renderBase,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BackendApiError } from "@clc/api/client/errors";
import { offeringKeys } from "@clc/api/features/offerings/queries";
import { $getRoot, $selectAll, type LexicalEditor } from "lexical";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { PoolVoucher, UserPool } from "@clc/api/features/pools/client";

const OWNER = "0xDeF0000000000000000000000000000000000456";
const OTHER = "0x9999999999999999999999999999999999999999";
const ADDRESS = "0xAbC0000000000000000000000000000000000123";
vi.mock("#/components/catalogs/add-to-catalog-button", () => ({ AddToCatalogButton: () => null }));
vi.mock("#/components/reviews/review-summary", () => ({
  ReviewSummaryContent: () => <span data-testid="pool-review-summary" />,
}));
vi.mock("#/components/reviews/voucher-reviews-panel", () => ({
  PoolReviewsPanel: () => <div data-testid="pool-reviews-panel" />,
}));
vi.mock("#/components/reports/report-list", () => ({
  ReportList: ({ reports }: { reports: Array<{ title: string }> }) => (
    <div aria-label="Posts">{reports.map((report) => report.title).join(", ")}</div>
  ),
}));

const mocks = vi.hoisted(() => ({
  listingPreview: vi.fn(),
  listingReview: vi.fn(),
  poolWants: vi.fn(),
  search: {} as Record<string, unknown>,
  auth: {
    state: "authenticated",
    isAuthenticated: true,
    isLoading: false,
    session: { address: "0xDeF0000000000000000000000000000000000456", chainId: 100 } as
      | { address: string; chainId: number; role?: string }
      | null
      | undefined,
  },
  poolResult: {
    data: undefined as UserPool | undefined,
    isPending: false,
    isError: false,
    privateInfo: undefined as
      | {
          isPending: boolean;
          isError: boolean;
          isFetching: boolean;
          refetch: ReturnType<typeof vi.fn>;
        }
      | undefined,
  },
  updateProfile: vi.fn(),
  vouchersResult: {
    vouchers: [] as PoolVoucher[],
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  },
  poolReportsResult: {
    data: { pages: [{ reports: [] as Array<{ id: string; title: string }> }] },
    isPending: false,
    isError: false,
    isFetching: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
  },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to: _to,
    params: _params,
    search: _search,
    replace: _replace,
    resetScroll: _resetScroll,
    preload: _preload,
    ...props
  }: Record<string, unknown> & { children?: ReactNode }) => (
    <a
      href="#test"
      data-to={typeof _to === "string" ? _to : undefined}
      data-search={_search ? JSON.stringify(_search) : undefined}
      {...(props as React.ComponentProps<"a">)}
    >
      {children}
    </a>
  ),
  useRouter: () => ({ history: { back: vi.fn() } }),
  useCanGoBack: () => false,
  useNavigate: () => vi.fn(),
  useSearch: () => mocks.search,
}));

vi.mock("#/features/auth/hooks/use-auth-status", () => ({
  useAuthStatus: () => mocks.auth,
}));

vi.mock("#/features/pools/hooks/use-user-pools", () => ({
  useUserPoolByAddress: () => mocks.poolResult,
}));
vi.mock("#/lib/api/regions", () => ({
  regionsClient: { poolListingReview: mocks.listingReview },
}));
vi.mock("#/lib/api/wants", () => ({
  wantsClient: { pool: mocks.poolWants },
}));
vi.mock("#/components/regions/pool-listing-review", () => ({
  PoolListingReview: () => <div>Private listing review</div>,
}));

vi.mock("#/features/pools/hooks/use-pool-vouchers", () => ({
  usePoolVouchersWithStatus: () => mocks.vouchersResult,
}));

vi.mock("#/features/home/hooks/use-reports", () => ({
  usePoolReportsInfinite: () => mocks.poolReportsResult,
}));

vi.mock("#/features/pools/hooks/use-update-pool-profile", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useUpdatePoolProfile: () => ({ mutateAsync: mocks.updateProfile, isPending: false }),
}));

vi.mock("#/hooks/use-deployment", () => ({
  useTokenTags: () => ({
    data: ["Agriculture", "Food"],
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

vi.mock("#/hooks/use-vocabulary", () => ({
  useUnitsOfAccount: () => ({
    data: [],
    isError: false,
    refetch: vi.fn(),
  }),
}));

// Cropping and uploading are covered by the shared field's tests.
vi.mock("#/features/images/use-image-upload", () => ({
  useImageUpload: () => ({
    mutateAsync: vi.fn(),
    reset: () => {},
    isPending: false,
    isError: false,
  }),
}));

vi.mock("./pool-offerings-panel", () => ({
  PoolOfferingsPanel: () => <div data-testid="offerings-panel" />,
}));

// The on-chain steward surface has its own tests; here it only needs to stay out
// of the way of the catalog editor, and its chain reads out of this render.
vi.mock("#/features/pools/hooks/use-pool-quoter", () => ({
  usePoolQuoterKind: () => ({ kind: "unknown", isPending: false }),
  usePoolVoucherFeedStatuses: () => null,
}));

// The controls panel renders for real — it owns the catalog editor now, so a
// stub here would assert against the test's own copy of the gating. Only its
// chain reads are mocked out.
vi.mock("#/features/pools/hooks/use-pool-treasury", () => ({
  usePoolTreasury: () => ({ data: undefined }),
  poolTreasuryQueryKeys: { all: ["pool-treasury"] },
}));

vi.mock("#/features/pools/hooks/use-pool-fee-settings", () => ({
  usePoolFeeSettings: () => ({ data: undefined }),
  poolFeeSettingsQueryKeys: { all: ["pool-fee-settings"] },
}));

vi.mock("#/features/pools/hooks/use-pool-admin", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePoolAdminRelay: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("#/features/ownership/hooks/use-asset-owner-info", async () => {
  const { useAuthStatus } = await import("#/features/auth/hooks/use-auth-status");
  return {
    useAssetOwnerInfo: (_address: string, owner: string | null | undefined) => {
      const auth = useAuthStatus();
      return {
        owner,
        info: undefined,
        pending: false,
        isSafeOwned: false,
        isSafeSigner: false,
        unsupportedOwner: false,
        canManage:
          !!owner &&
          !!auth.session?.address &&
          auth.session.address.toLowerCase() === owner.toLowerCase(),
      };
    },
  };
});
vi.mock("wagmi", () => ({
  useConnection: () => ({ address: OWNER }),
  useClient: () => undefined,
}));

vi.mock("./pool-voucher-sheet", () => ({
  PoolVoucherSheet: ({
    open,
    voucher,
    approveSeed,
  }: {
    open: boolean;
    voucher: unknown;
    approveSeed?: unknown;
  }) =>
    open && voucher === null ? (
      <div data-testid="approve-sheet">{JSON.stringify(approveSeed ?? null)}</div>
    ) : null,
}));

// The picker geocodes and renders a map; the editor only needs it to hold a place.
vi.mock("#/components/ui/location-picker", () => ({
  LocationPicker: ({
    value,
    onChange,
  }: {
    value?: { locationName: string };
    onChange: (value: undefined) => void;
  }) => (
    <button type="button" onClick={() => onChange(undefined)}>
      {value?.locationName ?? "Choose a location"}
    </button>
  ),
}));

// The shell only defers the chunk; these tests are about the editor inside it.
vi.mock("#/components/ui/markdown-editor", async () => {
  const editor = await import("#/components/ui/markdown-editor-lexical");
  return { MarkdownEditor: editor.MarkdownEditorLexical };
});

import { PoolDetailPage } from "./pool-detail-page";
import { PoolProfileEditorSheet } from "./pool-profile-editor-sheet";

let queryClient: QueryClient;

function render(ui: ReactNode) {
  return renderBase(ui, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}

function pool(overrides: Partial<UserPool> = {}): UserPool {
  return {
    id: "7",
    chainId: 100,
    address: ADDRESS,
    name: "Kilifi Traders",
    symbol: "KLF",
    ownerAddress: OWNER,
    feePpm: null,
    feeAddress: null,
    tokenRegistryAddress: null,
    limiterAddress: null,
    quoterAddress: null,
    quoterType: null,
    feePolicyAddress: null,
    protocolFeeControllerAddress: null,
    feesDecoupled: false,
    decimals: 6,
    description: "Traders around the Kilifi market.",
    unitOfAccount: "KES",
    locationName: "Kilifi, KEN",
    geoLat: -3.63,
    geoLng: 39.85,
    email: "steward@example.org",
    website: "https://example.org",
    phone: "+254700000000",
    imageUrl: "https://cdn.example/pool.webp",
    bannerUrl: null,
    terms: "https://example.org/terms",
    defaultVoucherId: null,
    voucherCount: 0,
    tags: ["Food"],
    ...overrides,
  };
}

const savedProfile = {
  description: "Traders around the Kilifi market.",
  unitOfAccount: "KES",
  email: "steward@example.org",
  website: "https://example.org",
  phone: "+254700000000",
  terms: "https://example.org/terms",
  locationName: "Kilifi, KEN",
  geoLat: -3.63,
  geoLng: 39.85,
  tags: ["Food"],
};

beforeEach(() => {
  mocks.listingPreview.mockReset().mockReturnValue({ ready: true, required: false, query: {} });
  mocks.poolWants.mockReset().mockResolvedValue({ wants: [], first: 0, last: 0 });
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mocks.search = {};
  mocks.vouchersResult.vouchers = [];
  mocks.vouchersResult.isPending = false;
  mocks.vouchersResult.isError = false;
  mocks.poolResult.data = pool();
  mocks.poolResult.privateInfo = undefined;
  mocks.poolReportsResult.data = { pages: [{ reports: [] }] };
  mocks.poolReportsResult.isPending = false;
  mocks.poolReportsResult.isError = false;
  mocks.poolReportsResult.isFetching = false;
  mocks.poolReportsResult.hasNextPage = false;
  mocks.poolReportsResult.isFetchingNextPage = false;
  mocks.poolReportsResult.refetch.mockReset();
  mocks.poolReportsResult.fetchNextPage.mockReset();
  mocks.updateProfile.mockReset();
  mocks.updateProfile.mockResolvedValue(pool({ name: "Kilifi Market Traders" }));
});

afterEach(() => {
  queryClient.clear();
  mocks.auth.state = "authenticated";
  mocks.auth.isAuthenticated = true;
  mocks.auth.isLoading = false;
  mocks.auth.session = { address: OWNER, chainId: 100 };
});

describe("PoolDetailPage Offers refresh", () => {
  it("offers Share in the Pool header for guests", () => {
    mocks.auth.isAuthenticated = false;
    mocks.auth.session = null;
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    expect(
      screen.getByRole("button", { name: "Share" }).closest("section")?.querySelector("h1"),
    ).toBeTruthy();
  });
  const voucher = (tokenAddress: string) => ({ tokenAddress, active: true }) as PoolVoucher;

  it("refreshes this pool's Offers when vouchers are added or removed, without a reload", async () => {
    const key = offeringKeys.byPoolInfinite(ADDRESS, 20);
    const otherKey = offeringKeys.byPoolInfinite(OTHER, 20);
    queryClient.setQueryData(key, { pages: [], pageParams: [] });
    queryClient.setQueryData(otherKey, { pages: [], pageParams: [] });
    const view = render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    await waitFor(() => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true));

    for (const vouchers of [[voucher(OWNER), voucher(OTHER)], [voucher(OTHER)], []]) {
      queryClient.setQueryData(key, { pages: [], pageParams: [] });
      mocks.vouchersResult.vouchers = vouchers;
      view.rerender(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
      await waitFor(() => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true));
      expect(queryClient.getQueryState(otherKey)?.isInvalidated).toBe(false);
    }
  });

  it("waits for the complete voucher list and ignores order, casing, and metadata changes", async () => {
    const key = offeringKeys.byPoolInfinite(ADDRESS, 20);
    queryClient.setQueryData(key, { pages: [], pageParams: [] });
    mocks.vouchersResult.vouchers = [voucher(OWNER)];
    mocks.vouchersResult.isPending = true;
    const view = render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);

    mocks.vouchersResult.vouchers.push(voucher(OTHER));
    mocks.vouchersResult.isPending = false;
    view.rerender(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    await waitFor(() => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true));

    queryClient.setQueryData(key, { pages: [], pageParams: [] });
    mocks.vouchersResult.vouchers = [
      voucher(OTHER),
      { ...voucher(OWNER.toLowerCase()), name: "Updated name" },
    ];
    view.rerender(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    await act(async () => {});
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
  });
});

describe("PoolDetailPage pool details editor", () => {
  it("keeps the same guest Message action across tabs with no owner address", () => {
    mocks.auth.state = "guest";
    mocks.auth.isAuthenticated = false;
    mocks.auth.session = null;
    mocks.poolResult.data = pool({ ownerAddress: null });
    const view = render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);

    const message = screen.getByRole("link", { name: "Message" });
    const search = JSON.parse(message.getAttribute("data-search") ?? "{}");
    expect(message.getAttribute("data-to")).toBe("/onboarding");
    expect(search).toEqual({
      step: "signin",
      redirect: `/?tab=activity&section=messages&messageKind=pool&messageResource=${ADDRESS}`,
    });
    view.rerender(<PoolDetailPage poolAddress={ADDRESS} activeTab="holdings" />);
    expect(screen.getByRole("link", { name: "Message" })).toBe(message);
  });

  it("opens a retired pool on Holdings and keeps withdrawals while hiding new pool actions", () => {
    mocks.poolResult.data = pool({ active: false });
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    expect(screen.getByText("Retired pool")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Swap" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Deposit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Receive" })).toBeNull();
    expect(screen.getByRole("button", { name: "Withdraw liquidity" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Withdraw fees" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Holdings" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(screen.getByRole("tabpanel", { name: "Holdings" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Activity" })).toBeTruthy();
  });

  it("keeps recovery available and opens the linked Wants tab only once the Pool is approved", async () => {
    mocks.poolResult.data = pool({ listingStatus: "pending" });
    const screenView = () => <PoolDetailPage poolAddress={ADDRESS} activeTab="wants" />;
    const view = render(screenView());
    expect(screen.getByText("Private listing review")).toBeTruthy();
    expect(screen.getByRole("tabpanel", { name: "Holdings" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Withdraw liquidity" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Swap" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Deposit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    expect(screen.queryByTestId("pool-reviews-panel")).toBeNull();
    expect(screen.queryByRole("tab", { name: "Wants" })).toBeNull();
    expect(mocks.poolWants).not.toHaveBeenCalled();

    mocks.poolResult.data = pool({ listingStatus: "approved" });
    view.rerender(screenView());
    expect(screen.queryByText("Private listing review")).toBeNull();
    const wants = screen.getByRole("tabpanel", { name: "Wants" });
    expect(await within(wants).findByText("No Wants are connected to this pool yet.")).toBeTruthy();
    expect(mocks.poolWants).toHaveBeenCalledExactlyOnceWith(
      ADDRESS,
      expect.objectContaining({ perPage: 20 }),
      expect.any(AbortSignal),
    );
  });

  it("keeps guest browsing public while hiding wallet and private pool controls", () => {
    mocks.auth.isAuthenticated = false;
    mocks.auth.session = null;

    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);

    expect(screen.getByTestId("offerings-panel")).toBeTruthy();
    expect(screen.getByTestId("pool-review-summary")).toBeTruthy();
    expect(screen.getByTestId("pool-reviews-panel")).toBeTruthy();
    expect(
      screen
        .getByTestId("offerings-panel")
        .compareDocumentPosition(screen.getByTestId("pool-reviews-panel")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Posts" })).toBeTruthy();
    expect(screen.getByText("Sign in to view posts.")).toBeTruthy();
    const viewAll = screen.getByRole("link", { name: "View all" });
    expect(viewAll.getAttribute("data-to")).toBe("/");
    expect(JSON.parse(viewAll.getAttribute("data-search") ?? "{}")).toEqual({
      tab: "posts",
      timing: "all",
      pools: `100:${ADDRESS.toLowerCase()}`,
    });
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Offerings",
      "Wants",
      "Holdings",
      "Info",
    ]);
    expect(screen.queryByRole("link", { name: "Swap" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Deposit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Receive" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Holdings" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Credit" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Activity" })).toBeNull();
  });

  it("renders related Pool Posts and retries a failed Posts read", () => {
    mocks.poolReportsResult.data = {
      pages: [{ reports: [{ id: "42", title: "Community harvest" }] }],
    };
    const loaded = render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    expect(screen.getByText("Community harvest")).toBeTruthy();
    loaded.unmount();

    mocks.poolReportsResult.data = { pages: [{ reports: [] }] };
    mocks.poolReportsResult.isError = true;
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(mocks.poolReportsResult.refetch).toHaveBeenCalledOnce();
  });

  it("gates Pool Info for guests and restores the complete panel after sign-in", () => {
    mocks.auth.isAuthenticated = false;
    mocks.auth.session = null;
    const guest = render(<PoolDetailPage poolAddress={ADDRESS} activeTab="info" />);

    expect(screen.getByText("Sign in")).toBeTruthy();
    expect(screen.queryByText("steward@example.org")).toBeNull();
    expect(screen.queryByText("Open in Maps")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Minimum Pool Terms and Conditions" }).getAttribute("href"),
    ).toBe("https://docs.cosmolocal.credit/governance/pool-terms/v1/");
    expect(screen.queryByText("https://example.org/terms")).toBeNull();
    guest.unmount();

    mocks.auth.isAuthenticated = true;
    mocks.auth.session = { address: OWNER, chainId: 100 };
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="info" />);
    expect(screen.getByRole("tabpanel", { name: "Info" })).toBeTruthy();
    expect(screen.getByText("steward@example.org")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open in Maps" })).toBeTruthy();
  });

  it("shows a private proposal without hiding published swap and deposit actions", () => {
    mocks.poolResult.data = pool({ listingStatus: "approved", listingEditVersion: "42" });
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    expect(screen.getByText("Private listing review")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Swap" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Deposit" })).toBeTruthy();
  });

  it("keeps Pool Info unavailable until its protected read succeeds and retries failures", () => {
    const refetch = vi.fn();
    mocks.poolResult.privateInfo = {
      isPending: true,
      isError: false,
      isFetching: true,
      refetch,
    };
    const pending = render(<PoolDetailPage poolAddress={ADDRESS} activeTab="info" />);
    expect(screen.getByText("Loading pool information…")).toBeTruthy();
    expect(screen.queryByText("steward@example.org")).toBeNull();
    pending.unmount();

    mocks.poolResult.privateInfo = {
      isPending: false,
      isError: true,
      isFetching: false,
      refetch,
    };
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="info" />);
    expect(screen.getByRole("alert").textContent).toContain("Couldn't load pool information.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("retries protected pool info from the owner editor", async () => {
    const refetch = vi.fn();
    mocks.poolResult.privateInfo = {
      isPending: false,
      isError: true,
      isFetching: false,
      refetch,
    };
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);

    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn't load pool information.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("offers the editor only to the pool's owner", () => {
    mocks.auth.session = { address: OTHER, chainId: 100 };
    const stranger = render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    expect(screen.queryByRole("button", { name: "Edit details" })).toBeNull();
    stranger.unmount();

    mocks.auth.session = { address: OWNER.toUpperCase(), chainId: 100 };
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    expect(screen.getByRole("button", { name: "Edit details" })).toBeTruthy();
  });

  it("hides the editor when the catalog does not know the owner", () => {
    mocks.poolResult.data = pool({ ownerAddress: null });
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    expect(screen.queryByRole("button", { name: "Edit details" })).toBeNull();
  });

  it("lets a superadmin edit a pool they do not own", () => {
    mocks.auth.session = { address: OTHER, chainId: 100, role: "SUPERADMIN" };
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    expect(screen.getByRole("button", { name: "Edit details" })).toBeTruthy();
  });

  it("opens the stored record in a sheet and saves the whole profile", async () => {
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    expect(screen.queryByLabelText("Display name")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = await screen.findByRole("dialog");
    const name = within(dialog).getByLabelText("Display name") as HTMLInputElement;
    expect(name.value).toBe("Kilifi Traders");
    expect((within(dialog).getByLabelText("Pool Description") as HTMLTextAreaElement).value).toBe(
      "Traders around the Kilifi market.",
    );
    expect((within(dialog).getByLabelText("Priced in") as HTMLInputElement).value).toBe(
      "KES - Kenyan Shillings",
    );
    expect((within(dialog).getByLabelText("Terms URL") as HTMLInputElement).value).toBe(
      "https://example.org/terms",
    );
    expect(within(dialog).getByText("Kilifi, KEN")).toBeTruthy();

    fireEvent.change(name, { target: { value: "Kilifi Market Traders" } });
    fireEvent.change(within(dialog).getByLabelText("Contact Email"), { target: { value: "" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(mocks.updateProfile).toHaveBeenCalledWith({
        ...savedProfile,
        displayName: "Kilifi Market Traders",
        email: "",
        clearContactFields: ["email"],
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("revises a private draft without losing its pin, banner or review ID", async () => {
    mocks.poolResult.data = pool({ listingStatus: "approved", listingEditVersion: "24" });
    mocks.listingReview.mockResolvedValue({
      review: { id: "24", action: "edit" },
      proposed: {
        ...mocks.poolResult.data,
        name: "Proposed Pool",
        bannerUrl: "https://example.org/new-banner.webp",
      },
    });
    const policy = { policyVersion: "current", editVersion: "24" };
    mocks.listingPreview.mockReturnValue({ ready: true, required: true, query: { data: policy } });
    mocks.updateProfile.mockResolvedValueOnce({ submittedEditVersion: "25" });
    const cover = render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const displayName = await screen.findByLabelText("Display name");
    expect(displayName).toHaveProperty("value", "Proposed Pool");
    const save = screen.getByRole("button", { name: "Save changes" });
    policy.editVersion = "25";
    cover.rerender(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    await waitFor(() => expect(save).toHaveProperty("disabled", true));
    await act(async () => fireEvent.submit((save as HTMLButtonElement).form!));
    expect(mocks.updateProfile).not.toHaveBeenCalled();
    policy.editVersion = "24";
    cover.rerender(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.change(displayName, { target: { value: "Final proposal" } });
    await waitFor(() => expect(save).toHaveProperty("disabled", false));
    fireEvent.click(save);
    await waitFor(() =>
      expect(mocks.updateProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          displayName: "Final proposal",
          listingEditVersion: "24",
          listingPolicyVersion: "current",
          bannerUrl: "https://example.org/new-banner.webp",
          geoLat: savedProfile.geoLat,
          geoLng: savedProfile.geoLng,
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps cleared fields in a draft and lets the owner retry a failed save", async () => {
    mocks.poolResult.data = pool({
      listingStatus: "approved",
      listingEditVersion: "24",
      bannerUrl: "https://example.org/live-banner.webp",
    });
    mocks.listingReview.mockResolvedValue({
      review: { id: "24", action: "edit" },
      proposed: {
        name: null,
        description: null,
        unitOfAccount: null,
        imageUrl: null,
        bannerUrl: null,
        tags: null,
        terms: null,
        locationName: null,
        geoLat: null,
        geoLng: null,
      },
    });
    const refetch = vi.fn();
    mocks.listingPreview.mockReturnValue({
      ready: true,
      required: true,
      query: { data: { policyVersion: "current", editVersion: "24" }, refetch },
    });
    mocks.updateProfile.mockRejectedValueOnce(new Error("Network unavailable"));
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const name = await screen.findByLabelText("Display name");
    const dialog = within(screen.getByRole("dialog"));
    expect(name).toHaveProperty("value", "Kilifi Traders");
    expect(dialog.getByLabelText("Pool Description")).toHaveProperty("value", "");
    expect(dialog.getByLabelText("Terms URL")).toHaveProperty("value", "");
    expect(dialog.getByRole("button", { name: "Choose a location" })).toBeTruthy();
    const description = dialog.getByLabelText("Pool Description");
    fireEvent.change(description, { target: { value: "Revised draft description" } });
    const save = dialog.getByRole("button", { name: "Save changes" });
    await act(async () => fireEvent.click(save));
    expect(description).toHaveProperty("value", "Revised draft description");
    expect(refetch).not.toHaveBeenCalled();
    fireEvent.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const expected = expect.objectContaining({
      description: "Revised draft description",
      imageUrl: "",
      bannerUrl: "",
      unitOfAccount: "",
      tags: [],
      terms: "",
      locationName: "",
      geoLat: null,
      geoLng: null,
      listingEditVersion: "24",
      listingPolicyVersion: "current",
    });
    expect(mocks.updateProfile.mock.calls).toEqual([[expected], [expected]]);
  });

  it("keeps the Pool edit open and refreshes the policy after a stale save", async () => {
    const refetch = vi.fn();
    mocks.listingPreview.mockReturnValue({
      ready: true,
      required: true,
      query: { data: { policyVersion: "old-policy" }, refetch },
    });
    mocks.updateProfile.mockRejectedValueOnce(
      new BackendApiError(409, "Review the rules", "LISTING_POLICY_CHANGED"),
    );
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="info" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = await screen.findByRole("dialog");
    const name = within(dialog).getByLabelText("Display name");
    fireEvent.change(name, { target: { value: "Kilifi Market Traders" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(refetch).toHaveBeenCalledOnce());
    expect(mocks.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        listingPolicyVersion: "old-policy",
        displayName: "Kilifi Market Traders",
      }),
    );
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(name).toHaveProperty("value", "Kilifi Market Traders");
  });

  it("keeps an unlabeled legacy pin available for policy checks after the session resolves", async () => {
    const legacy = pool({ locationName: null });
    const pin = { locationName: "", lat: legacy.geoLat, lng: legacy.geoLng };
    const target = { poolAddress: ADDRESS };
    const close = vi.fn();
    const editor = () => <PoolProfileEditorSheet pool={legacy} open onClose={close} />;
    const authenticated = { ...mocks.auth };
    Object.assign(mocks.auth, {
      state: "loading",
      isLoading: true,
      isAuthenticated: false,
      session: null,
    });
    const view = render(editor());
    await screen.findByRole("dialog");
    expect(mocks.listingPreview).toHaveBeenLastCalledWith("", pin, true, target);

    Object.assign(mocks.auth, authenticated);
    view.rerender(editor());
    expect(mocks.listingPreview).toHaveBeenLastCalledWith(OWNER, pin, true, target);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save changes" })));
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  // The label is an override, and an ordinary metadata save must not create one.
  it("leaves an untouched display name and logo out of the write", async () => {
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = await screen.findByRole("dialog");

    fireEvent.change(within(dialog).getByLabelText("Pool Description"), {
      target: { value: "Traders and farmers around the Kilifi market." },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledTimes(1));
    const written = mocks.updateProfile.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(written.description).toBe("Traders and farmers around the Kilifi market.");
    expect("displayName" in written).toBe(false);
    expect("imageUrl" in written).toBe(false);
  });

  it("clears an override when the owner restores the immutable contract name", async () => {
    mocks.poolResult.data = pool({
      name: "Kilifi Traders",
      contractName: "Kilifi Community Pool",
    });
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = await screen.findByRole("dialog");

    fireEvent.change(within(dialog).getByLabelText("Display name"), {
      target: { value: "Kilifi Community Pool" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledTimes(1));
    expect(mocks.updateProfile.mock.calls[0]?.[0]).toMatchObject({ displayName: "" });
  });

  it("does not write a display name shorter than a pool name may be", async () => {
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = await screen.findByRole("dialog");

    fireEvent.change(within(dialog).getByLabelText("Display name"), { target: { value: "Ki" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "Pool name must be at least 3 characters",
    );
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it("keeps an existing minimum link out of the additional terms field", async () => {
    mocks.poolResult.data = pool({
      terms: "https://docs.cosmolocal.credit/governance/pool-terms/v1/",
    });
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("radio", { name: "Provide a link" }).hasAttribute("data-checked")).toBe(
      true,
    );
    expect(dialog.getByLabelText("Terms URL")).toHaveProperty("value", "");
    expect(dialog.getByRole("link", { name: "Minimum Pool Terms and Conditions" })).toBeTruthy();
    expect(dialog.getByText(/become the property of the pool owner/)).toBeTruthy();
  });

  it("opens written terms formatted in the editor, with no syntax hint to read", async () => {
    mocks.poolResult.data = pool({ terms: "## House rules\n\nSettle every **Friday**." });
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = await screen.findByRole("dialog");

    const terms = await within(dialog).findByRole("textbox", {
      name: "Shown to anyone using this pool",
    });
    expect(terms.querySelector("h2")?.textContent).toBe("House rules");
    expect(terms.querySelector("strong")?.textContent).toBe("Friday");
    expect(within(dialog).queryByRole("button", { name: "Preview" })).toBeNull();
    expect(within(dialog).queryByText(/Markdown: \*\*bold\*\*/)).toBeNull();
  });

  it("saves terms formatted from the toolbar as markdown", async () => {
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = await screen.findByRole("dialog");

    // A new text draft starts empty even when a link already exists.
    fireEvent.click(within(dialog).getByRole("radio", { name: "Write additional terms" }));
    const terms = (await within(dialog).findByRole("textbox", {
      name: "Shown to anyone using this pool",
    })) as HTMLElement & { __lexicalEditor: LexicalEditor };
    expect(terms.textContent).toBe("");

    await act(async () => {
      terms.__lexicalEditor.update(() => {
        $getRoot().selectEnd().insertText("Settle every Friday");
      });
    });
    await act(async () => {
      terms.__lexicalEditor.update(() => {
        $selectAll();
      });
    });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Bulleted list" }));
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledTimes(1));
    expect(mocks.updateProfile.mock.calls[0]?.[0]).toMatchObject({
      terms: "- Settle every Friday",
    });
  });

  it("shows the currency it was switched to", async () => {
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = await screen.findByRole("dialog");
    const currency = within(dialog).getByLabelText("Priced in") as HTMLInputElement;

    fireEvent.focus(currency);
    fireEvent.change(currency, { target: { value: "Tanzan" } });
    const option = screen.getByRole("option", { name: "TZS - Tanzanian Shilling" });
    fireEvent.pointerDown(option, { pointerType: "touch" });
    fireEvent.click(option);

    expect(currency.value).toBe("TZS - Tanzanian Shilling");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(mocks.updateProfile).toHaveBeenCalledWith({ ...savedProfile, unitOfAccount: "TZS" }),
    );
  });

  it("keeps an existing oracle pool's unit of account read-only", async () => {
    mocks.poolResult.data = pool({ quoterType: "oracle", unitOfAccount: "KES" });
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = await screen.findByRole("dialog");

    expect((within(dialog).getByLabelText("Priced in") as HTMLInputElement).disabled).toBe(true);
    expect(
      within(dialog).getByText("The unit of account is fixed by this pool's deployed oracle."),
    ).toBeTruthy();
  });
});

describe("PoolDetailPage on-chain management", () => {
  it("opens and closes Receive while keeping the Message action available", async () => {
    mocks.auth.session = { address: OTHER, chainId: 100 };
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);

    fireEvent.click(screen.getByRole("button", { name: "Receive" }));
    const sheet = await screen.findByRole("dialog", { name: "Receive vouchers" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Done" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Receive vouchers" })).toBeNull(),
    );
    expect(screen.getByRole("link", { name: "Message" })).toBeTruthy();
  });

  it("offers the steward controls to the pool's owner", () => {
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="holdings" />);
    expect(screen.getByRole("button", { name: "Withdraw liquidity" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve voucher" })).toBeTruthy();
  });

  it("withholds them from a superadmin who does not own the pool", () => {
    // Every call behind these is `onlyOwner`, so a superadmin pressing them
    // would only be signing a revert. They keep the catalog editor.
    mocks.auth.session = { address: OTHER, chainId: 100, role: "SUPERADMIN" };
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="holdings" />);
    expect(screen.queryByRole("button", { name: "Withdraw liquidity" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve voucher" })).toBeNull();
    expect(screen.getByRole("button", { name: "Edit details" })).toBeTruthy();
  });

  it("opens the approve sheet with its seeds from a steward-approve link", () => {
    mocks.search = {
      tab: "holdings",
      tool: "approve",
      candidate: "0x1a3E18f7329bb8b533E5Be0D8B176eE1ed73563d",
      exchangeRate: "1",
      creditLimit: "500",
    };
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="holdings" />);

    expect(JSON.parse(screen.getByTestId("approve-sheet").textContent ?? "null")).toEqual({
      candidate: "0x1a3E18f7329bb8b533E5Be0D8B176eE1ed73563d",
      exchangeRate: "1",
      creditLimit: "500",
    });
  });

  it("leaves the page unchanged for a non-steward opening the same link", () => {
    mocks.search = { tab: "holdings", tool: "approve", candidate: OTHER };
    mocks.auth.session = { address: OTHER, chainId: 100 };
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="holdings" />);

    expect(screen.queryByTestId("approve-sheet")).toBeNull();
  });

  it("withholds them from anyone else", () => {
    mocks.auth.session = { address: OTHER, chainId: 100 };
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="holdings" />);
    expect(screen.queryByRole("button", { name: "Withdraw liquidity" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve voucher" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit details" })).toBeNull();
  });
});

describe("PoolDetailPage manager closure", () => {
  it("tells everyone when the pool's managing account is scheduled to close", () => {
    mocks.auth.session = { address: OTHER, chainId: 100 };
    mocks.poolResult.data = pool({
      managerClosure: { state: "SCHEDULED", closesAt: "2026-12-15T12:00:00Z" },
    });
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);

    const notice = screen.getByRole("status");
    expect(notice.textContent).toMatch(
      /^The account managing this pool is scheduled to close on December 1[45], 2026\. This pool remains active\.$/,
    );
  });

  it("leaves a retired pool with its own warning only", () => {
    mocks.poolResult.data = pool({
      active: false,
      managerClosure: { state: "CLOSED", closesAt: null },
    });
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);

    expect(screen.getByText("Retired pool")).toBeTruthy();
    expect(screen.queryByText(/This pool remains active/)).toBeNull();
  });

  it("shows nothing for a pool without a closure", () => {
    render(<PoolDetailPage poolAddress={ADDRESS} activeTab="offerings" />);
    expect(screen.queryByText(/The account managing this/)).toBeNull();
  });
});
