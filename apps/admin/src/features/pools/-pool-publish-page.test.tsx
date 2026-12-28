import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { formatVoucherAddress } from "@clc/core/features/catalog/logic";
import { GNOSIS_MAINNET_USDCE_ADDRESS } from "@clc/core/lib/constants/gnosis";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const OWNER = "0x33a573149db22e759fB9A38Bcc461C12855c2645";
const POOL_ADDRESS = "0x88a3c18f7329bb8b533e5be0d8b176ee1ed73563d";
const PIN = { lat: -1.3, lng: 36.85 };
const reverseLocation = vi.hoisted(() => vi.fn());
const getTokenTags = vi.hoisted(() => vi.fn());
const deployPool = vi.hoisted(() => vi.fn());
const trackOtx = vi.hoisted(() => vi.fn());
const getDeploymentContract = vi.hoisted(() => vi.fn());

vi.mock("#/lib/geo-client", () => ({
  reverseLocation: (...args: unknown[]) => reverseLocation(...args),
}));

// The images panel is hidden where the upload service is unconfigured, and the
// test env has no VITE_STORAGE_URL.
vi.mock("#/lib/storage", () => ({ isStorageConfigured: true }));

vi.mock("#/features/images/use-image-upload", () => ({
  useImageUpload: () => ({
    mutateAsync: (input: { purpose: string }) =>
      Promise.resolve({
        url: `https://cdn.test/pool/x_${input.purpose === "pool.banner" ? 1280 : 400}_ab.webp`,
        width: 400,
        height: 400,
        byteSize: 6516,
        contentType: "image/webp",
      }),
    reset: () => {},
    isPending: false,
    isError: false,
  }),
}));

vi.mock("#/components/ui/location-map.lazy", () => ({
  LocationMap: ({
    onLocationChange,
  }: {
    onLocationChange?: (lat: number, lng: number) => void;
  }) => (
    <button type="button" onClick={() => onLocationChange?.(PIN.lat, PIN.lng)}>
      Set pin
    </button>
  ),
}));

vi.mock("#/lib/api", () => ({
  clcApi: {
    deployments: {
      getTokenTags: () => getTokenTags(),
      getDeploymentContract: (...args: unknown[]) => getDeploymentContract(...args),
    },
    poolDeploy: {
      deployPool: (...args: unknown[]) => deployPool(...args),
    },
    auth: {
      getSession: () => Promise.resolve({ address: OWNER, role: "SUPERADMIN" }),
      trackOtx: (...args: unknown[]) => trackOtx(...args),
    },
  },
}));

vi.mock("#/features/auth/admin-session", () => ({
  useAdminSession: () => ({
    status: "authenticated",
    operator: { address: OWNER, role: "SUPERADMIN" },
  }),
}));

const { PoolPublishPage } = await import("./pool-publish-page");

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <Outlet />
      </QueryClientProvider>
    ),
  });
  const publish = createRoute({
    getParentRoute: () => root,
    path: "/pools/publish",
    component: PoolPublishPage,
  });
  const detail = createRoute({
    getParentRoute: () => root,
    path: "/pools/$address",
    component: () => <div>Pool record</div>,
    validateSearch: (search: Record<string, unknown>) => search,
  });
  const router = createRouter({
    routeTree: root.addChildren([publish, detail]),
    history: createMemoryHistory({ initialEntries: ["/pools/publish"] }),
  });
  return { router, ...render(<RouterProvider router={router} />) };
}

function fieldValue(name: string): string {
  const field = screen.getByRole("textbox", { name });
  return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    ? field.value
    : "";
}

async function fillRequiredFields() {
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
    target: { value: "Kilifi Market" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Symbol" }), {
    target: { value: "klf" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
    target: { value: "A weekly market pool" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Set pin" }));
  await waitFor(() => expect(fieldValue("Location")).toBe("Kilifi, Kenya"));
  const tagSearch = await screen.findByRole("combobox", { name: "Search pool tags" });
  fireEvent.click(tagSearch);
  fireEvent.click(screen.getByRole("option", { name: "Agriculture" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Email" }), {
    target: { value: "steward@kilifi.test" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Phone" }), {
    target: { value: "+254700000000" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Website" }), {
    target: { value: "https://kilifi.test" },
  });
  fireEvent.change(
    screen.getByRole("textbox", { name: "Additional Terms and Conditions (optional)" }),
    {
      target: { value: "https://kilifi.test/terms" },
    },
  );
}

describe("PoolPublishPage", () => {
  beforeEach(() => {
    reverseLocation.mockReset();
    getTokenTags.mockReset();
    deployPool.mockReset();
    trackOtx.mockReset();
    getDeploymentContract.mockReset();
    reverseLocation.mockResolvedValue("Kilifi, Kenya");
    getTokenTags.mockResolvedValue(["Agriculture", "Food"]);
    deployPool.mockResolvedValue({ trackingId: "track-1" });
    trackOtx.mockResolvedValue({
      otx: [
        {
          id: 1,
          trackingId: "track-1",
          otxType: "POOL_PROXY_DEPLOY",
          txHash: "0xabc",
          nonce: 1,
          replaced: false,
          createdAt: "2026-08-19T00:00:00Z",
          status: "SUCCESS",
        },
      ],
    });
    getDeploymentContract.mockResolvedValue({
      address: POOL_ADDRESS,
      admin: OWNER,
      name: "Kilifi Market",
      symbol: "KLF",
      status: "CONFIRMED",
      decimals: 6,
    });
  });

  it("names a dropped pin and publishes the pair with selected tags", async () => {
    const { router } = renderPage();

    expect(await screen.findByRole("heading", { name: "Publish pool" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Symbol" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Unit of account" })).toBeTruthy();
    expect(screen.getByText("0x33a573…5c2645")).toBeTruthy();
    expect(screen.queryByText("Decimals")).toBeNull();
    expect(screen.queryByText("Request")).toBeNull();
    expect(screen.queryByLabelText("Latitude")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByRole("button", { name: "Publish pool" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByRole("definition", { name: "Name" }).textContent).toBe("—");
    expect(screen.getByRole("definition", { name: "Email" }).textContent).toBe("—");
    expect(screen.getByRole("definition", { name: "Pin" }).textContent).toBe("—");

    await fillRequiredFields();
    fireEvent.change(screen.getByRole("textbox", { name: "Default fee (%)" }), {
      target: { value: "0.5" },
    });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Hold fees separately" }));

    expect(reverseLocation).toHaveBeenCalledWith(PIN.lat, PIN.lng, expect.anything());
    expect(screen.getByRole("button", { name: "Publish pool" }).hasAttribute("disabled")).toBe(
      false,
    );

    fireEvent.click(screen.getByRole("button", { name: "Publish pool" }));

    await waitFor(() => expect(deployPool).toHaveBeenCalledTimes(1));
    expect(deployPool).toHaveBeenCalledWith({
      name: "Kilifi Market",
      symbol: "KLF",
      decimals: "6",
      owner: OWNER,
      quoterType: "relative",
      feesDecoupled: true,
      feePolicyDefault: "0.5",
      unitOfAccount: "KES",
      description: "A weekly market pool",
      locationName: "Kilifi, Kenya",
      geoLat: PIN.lat,
      geoLng: PIN.lng,
      email: "steward@kilifi.test",
      website: "https://kilifi.test",
      phone: "+254700000000",
      terms: "https://kilifi.test/terms",
      tags: ["Agriculture"],
    });
    await waitFor(() => expect(trackOtx).toHaveBeenCalledWith("track-1"));
    await waitFor(() => expect(getDeploymentContract).toHaveBeenCalled());
    await waitFor(() => expect(router.state.location.pathname).toBe(`/pools/${POOL_ADDRESS}`));
  });

  it("stays on the publish page when the deployment reverts", async () => {
    trackOtx.mockResolvedValue({
      otx: [
        {
          id: 1,
          trackingId: "track-1",
          otxType: "POOL_TOKEN_INDEX_DEPLOY",
          txHash: "0xabc",
          nonce: 1,
          replaced: false,
          createdAt: "2026-08-19T00:00:00Z",
          status: "REVERTED",
        },
      ],
    });

    const { router } = renderPage();
    expect(await screen.findByRole("heading", { name: "Publish pool" })).toBeTruthy();
    await fillRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Publish pool" }));

    await waitFor(() => expect(trackOtx).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByText("Transaction failed on-chain (REVERTED).")).toBeTruthy(),
    );
    expect(getDeploymentContract).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe("/pools/publish");
  });

  it("defaults to relative pricing and searches the full currency catalog", async () => {
    renderPage();
    expect((await screen.findByRole("combobox", { name: "Pricing" })).textContent).toContain(
      "Relative pricing",
    );

    const currency = screen.getByRole("combobox", { name: "Unit of account" });
    fireEvent.click(currency);
    fireEvent.change(currency, { target: { value: "Tanzanian" } });
    fireEvent.click(screen.getByRole("option", { name: "TZS - Tanzanian Shilling" }));

    await waitFor(() =>
      expect((currency as HTMLInputElement).value).toBe("TZS - Tanzanian Shilling"),
    );
  });

  it("keeps relative pricing when a custom unit of account is added", async () => {
    renderPage();
    const unit = await screen.findByRole("combobox", { name: "Unit of account" });
    fireEvent.click(unit);
    fireEvent.change(unit, { target: { value: "community credits" } });
    fireEvent.click(screen.getByRole("button", { name: "Add “Community Credits”" }));

    expect(screen.getByText("No price feed for this unit.")).toBeTruthy();
    const pricing = screen.getByRole("combobox", { name: "Pricing" });
    expect(pricing.textContent).toContain("Relative pricing");
  });

  it("publishes a Gnosis KES pool with oracle pricing against USDC.e", async () => {
    // The base is the quoter's USD stable whatever the unit: every feed is quoted in USD.
    renderPage();
    expect(await screen.findByRole("heading", { name: "Publish pool" })).toBeTruthy();
    await fillRequiredFields();
    expect(screen.queryByText("No price feed for this unit.")).toBeNull();

    fireEvent.click(screen.getByRole("combobox", { name: "Pricing" }));
    // Base UI commits an unhighlighted item only for a touch pointer; jsdom fires no hover.
    const oracle = await screen.findByRole("option", { name: "Oracle pricing" });
    expect(oracle.getAttribute("aria-disabled")).not.toBe("true");
    fireEvent.pointerDown(oracle, { pointerType: "touch" });
    fireEvent.click(oracle);
    await waitFor(() =>
      expect(screen.getByRole("definition", { name: "Oracle base" }).textContent).toBe(
        formatVoucherAddress(GNOSIS_MAINNET_USDCE_ADDRESS),
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Publish pool" }));
    await waitFor(() => expect(deployPool).toHaveBeenCalledTimes(1));
    expect(deployPool).toHaveBeenCalledWith(
      expect.objectContaining({
        quoterType: "oracle",
        unitOfAccount: "KES",
        baseCurrency: GNOSIS_MAINNET_USDCE_ADDRESS,
      }),
    );
  });

  it("does not offer oracle pricing for a custom unit", async () => {
    renderPage();
    const unit = await screen.findByRole("combobox", { name: "Unit of account" });
    fireEvent.click(unit);
    fireEvent.change(unit, { target: { value: "community credits" } });
    fireEvent.click(screen.getByRole("button", { name: "Add “Community Credits”" }));

    fireEvent.click(screen.getByRole("combobox", { name: "Pricing" }));
    const oracle = await screen.findByRole("option", { name: "Oracle pricing" });
    expect(oracle.getAttribute("aria-disabled")).toBe("true");
  });

  it("accepts Markdown pool terms", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Publish pool" })).toBeTruthy();
    await fillRequiredFields();
    fireEvent.click(screen.getByRole("radio", { name: "Write additional terms" }));
    expect(
      screen.getAllByRole("link", { name: "Minimum Pool Terms and Conditions" }).length,
    ).toBeGreaterThan(0);
    fireEvent.change(
      screen.getByRole("textbox", { name: "Additional Terms and Conditions (optional)" }),
      {
        target: { value: "# Rules\n\nSettle every Friday." },
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "Publish pool" }));

    await waitFor(() => expect(deployPool).toHaveBeenCalledTimes(1));
    expect(deployPool.mock.calls[0]![0]).toMatchObject({
      terms: "# Rules\n\nSettle every Friday.",
    });
  });

  it("binds a filled field onto the deployment card", async () => {
    renderPage();
    expect((await screen.findByRole("definition", { name: "Name" })).textContent).toBe("—");

    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Kilifi Market" },
    });

    await waitFor(() =>
      expect(screen.getByRole("definition", { name: "Name" }).textContent).toBe("Kilifi Market"),
    );
  });

  it("hides the hold-fees checkbox when the fee is zero", async () => {
    renderPage();
    expect(await screen.findByRole("textbox", { name: "Default fee (%)" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "Hold fees separately" })).toBeNull();
  });
});

/** Selection opens the crop frame; confirming it is what uploads. */
async function confirmCrop() {
  await waitFor(() => expect(document.querySelector('[role="group"] img')).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Crop and upload" }));
}

describe("PoolPublishPage images", () => {
  // The same priming the block above uses: fillRequiredFields drops a pin, which
  // only names itself when the geocoder answers.
  beforeEach(() => {
    reverseLocation.mockReset();
    getTokenTags.mockReset();
    deployPool.mockReset();
    reverseLocation.mockResolvedValue("Kilifi, Kenya");
    getTokenTags.mockResolvedValue(["Agriculture", "Food"]);
    deployPool.mockResolvedValue({ trackingId: "track-1" });
  });

  it("publishes without images, sending neither key", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { name: "Publish pool" })).toBeTruthy();
    await fillRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Publish pool" }));

    await waitFor(() => expect(deployPool).toHaveBeenCalledTimes(1));
    const payload = deployPool.mock.calls[0]![0] as object;
    // Absent rather than "": the deploy request treats these as optional, and an
    // empty string is not a URL clc-core would accept.
    expect("imageUrl" in payload).toBe(false);
    expect("bannerUrl" in payload).toBe(false);
  });

  it("carries an uploaded logo and banner into the deploy request", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { name: "Publish pool" })).toBeTruthy();
    await fillRequiredFields();

    // One at a time: the frame is modal, so the second file cannot be chosen
    // until the first is framed.
    fireEvent.change(screen.getByLabelText("Logo", { selector: "input" }), {
      target: { files: [new File([new Uint8Array(8)], "logo.png", { type: "image/png" })] },
    });
    await confirmCrop();

    fireEvent.change(screen.getByLabelText("Banner", { selector: "input" }), {
      target: { files: [new File([new Uint8Array(8)], "banner.jpg", { type: "image/jpeg" })] },
    });
    await confirmCrop();

    await waitFor(() => expect(screen.getAllByRole("button", { name: /replace/i }).length).toBe(2));

    fireEvent.click(screen.getByRole("button", { name: "Publish pool" }));

    await waitFor(() => expect(deployPool).toHaveBeenCalledTimes(1));
    expect(deployPool.mock.calls[0]![0]).toMatchObject({
      imageUrl: "https://cdn.test/pool/x_400_ab.webp",
      bannerUrl: "https://cdn.test/pool/x_1280_ab.webp",
    });
  });

  it("gives the images a card of their own in the first row", async () => {
    // They started in a card, went into the pool card, and came back out: the
    // pool card was the widest thing on the page and the images are what pays for
    // narrowing it. jsdom lays nothing out, so assert the arrangement — same grid,
    // separate cards, three tracks — rather than the pixels.
    renderPage();

    const name = await waitFor(() => screen.getByLabelText("Name", { selector: "input" }));
    const poolCard = name.closest("section");
    const imagesCard = screen.getByLabelText("Logo", { selector: "input" }).closest("section");

    expect(imagesCard).toBeTruthy();
    expect(imagesCard).not.toBe(poolCard);
    expect(screen.getByRole("heading", { name: "Images" })).toBeTruthy();
    expect(imagesCard?.contains(screen.getByLabelText("Banner", { selector: "input" }))).toBe(true);
    expect(imagesCard?.parentElement).toBe(poolCard?.parentElement);
    expect(poolCard?.parentElement?.className).toContain(
      "xl:grid-cols-[7fr_minmax(13rem,3fr)_4fr]",
    );
  });
});
