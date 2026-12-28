import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { renderInShell } from "#/desktop/shell/-shell-test-router";
import type * as VoucherSectionBits from "./detail/voucher-section-bits";

const ADDRESS = "0x2222222222222222222222222222222222222222" as const;
const state = vi.hoisted(() => ({
  signedIn: false,
  hasDetail: true,
  hasHolderAccess: false,
  listingStatus: undefined as "pending" | undefined,
  detailError: false,
  retryDetail: vi.fn(),
  displaySymbol: undefined as string | null | undefined,
  legacySymbol: undefined as string | undefined,
  wants: [] as {
    id: string;
    name: string;
    locationName: string;
    tags: string[];
    imageUrl: null;
    markerIcon: "question";
    markerColor: "orange";
    state: "active";
  }[],
}));

vi.mock("wagmi", () => ({ useConnection: () => ({ address: undefined }) }));
vi.mock("#/features/auth/hooks/use-auth-status", () => ({
  useAuthStatus: () => ({
    state: state.signedIn ? "authenticated" : "guest",
    isAuthenticated: state.signedIn,
    isLoading: false,
  }),
}));
vi.mock("#/features/wallet/hooks/use-account-balances", () => ({
  useAllAccountTokens: () => ({ tokens: [], isPending: false }),
}));
vi.mock("#/features/pools/hooks/use-pool-vouchers", () => ({
  usePoolVouchersInfinite: () => ({ data: undefined, isPending: false }),
}));
vi.mock("#/features/home/hooks/use-market-voucher-detail", () => ({
  useMarketVoucherDetail: () => ({
    data: state.hasDetail
      ? {
          id: "8",
          address: "0x2222222222222222222222222222222222222222",
          name: "Community voucher",
          symbol: "COM",
          displaySymbol: state.displaySymbol,
          legacySymbol: state.legacySymbol,
          chainId: 100,
          ownerAddress: "0x1111111111111111111111111111111111111111",
          active: true,
          listingStatus: state.listingStatus,
          tags: [],
          lat: null,
          lng: null,
          decimals: 6,
        }
      : undefined,
    isPending: false,
    isError: state.detailError,
    refetch: state.retryDetail,
  }),
}));
vi.mock("#/features/ownership/hooks/use-asset-owner", () => ({
  useAssetOwner: (_address: string, owner: string | null) => owner,
}));
vi.mock("#/features/home/hooks/use-discovery-distance-origin", () => ({
  useDiscoveryDistanceOrigin: () => null,
}));
vi.mock("#/components/vouchers/voucher-summary", () => ({
  useVoucherBalanceSummary: () => ({ status: "hidden", hasPositiveBalance: false }),
}));
vi.mock("#/components/wallet", () => ({ VoucherAvatar: () => null, WALLET_TOKEN_BY_ID: {} }));
vi.mock("#/components/messaging/resource-owner-contact", () => ({
  ResourceMessageButton: () => <button type="button">Message</button>,
}));
vi.mock("#/desktop/vouchers/detail/voucher-actions", () => ({ VoucherActionCells: () => null }));
vi.mock("#/desktop/vouchers/detail/voucher-catalog-button", () => ({
  VoucherCatalogButton: () => null,
}));
vi.mock("#/desktop/vouchers/detail/voucher-info", () => ({
  useCanEditVoucher: () => ({
    canEdit: false,
    holderAccess: state.hasHolderAccess
      ? { viewer: "0x1111111111111111111111111111111111111111", chainId: 100 }
      : undefined,
  }),
  VoucherInfoDesk: () => <div>Voucher information</div>,
}));
vi.mock("#/desktop/vouchers/detail/voucher-offerings", () => ({
  VoucherOfferingsDesk: () => <h2>Offerings</h2>,
}));
vi.mock("#/desktop/vouchers/detail/voucher-posts", () => ({
  VoucherPostsDesk: () => <h2>Posts</h2>,
}));
vi.mock("#/desktop/vouchers/detail/voucher-reviews", () => ({
  VoucherReviewsDesk: () => <h2>Reviews</h2>,
}));
vi.mock("#/desktop/vouchers/detail/voucher-activity", () => ({
  VoucherActivityDesk: () => <h2>Activity</h2>,
}));
vi.mock("#/desktop/vouchers/detail/voucher-section-bits", async (importOriginal) => ({
  ...(await importOriginal<typeof VoucherSectionBits>()),
  VoucherBalanceLine: () => null,
  VoucherRatingLine: () => null,
  VoucherShareButton: () => <button type="button">Share</button>,
}));
vi.mock("#/features/wants/hooks/use-voucher-wants", () => ({
  useVoucherWants: () => ({
    wants: state.wants,
    query: { isSuccess: true, isPending: false, isError: false, hasNextPage: false },
  }),
}));

import { VoucherDesk } from "./voucher-desk";

beforeEach(() => {
  state.signedIn = false;
  state.hasDetail = true;
  state.hasHolderAccess = false;
  state.listingStatus = undefined;
  state.detailError = false;
  state.retryDetail.mockClear();
  state.displaySymbol = undefined;
  state.legacySymbol = undefined;
  state.wants = [
    {
      id: "9",
      name: "Repair a wheel",
      locationName: "Kilifi",
      tags: [],
      imageUrl: null,
      markerIcon: "question",
      markerColor: "orange",
      state: "active",
    },
  ];
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Voucher desktop heading", () => {
  it("hides public contact and share actions on a pending Voucher", async () => {
    state.listingStatus = "pending";
    await renderInShell(<VoucherDesk voucherAddress={ADDRESS} />, `/vouchers/${ADDRESS}`);

    expect(screen.getByRole("heading", { level: 1, name: "Community voucher" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Message" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
  });

  it("retries a failed Voucher detail read without exposing its actions", async () => {
    state.hasDetail = false;
    state.detailError = true;
    await renderInShell(<VoucherDesk voucherAddress={ADDRESS} />, `/vouchers/${ADDRESS}`);

    expect(screen.getByText("Couldn't load this voucher.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Message" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(state.retryDetail).toHaveBeenCalledTimes(1);
  });

  it("shows the saved display symbol beside the Voucher name", async () => {
    state.displaySymbol = "LOCAL";
    await renderInShell(<VoucherDesk voucherAddress={ADDRESS} />, `/vouchers/${ADDRESS}`);

    const heading = screen.getByRole("heading", { level: 1, name: "Community voucher LOCAL" });
    expect(within(heading).getByText("LOCAL").getAttribute("dir")).toBe("ltr");
    expect(
      screen
        .getByRole("link", { name: "Minimum Voucher Terms and Conditions" })
        .getAttribute("href"),
    ).toBe("https://docs.cosmolocal.credit/governance/voucher-terms/v1/");
    expect(screen.queryByRole("region", { name: "Info" })).toBeNull();
  });

  it("leaves the minimum terms to the Info panel when signed in", async () => {
    state.signedIn = true;
    await renderInShell(<VoucherDesk voucherAddress={ADDRESS} />, `/vouchers/${ADDRESS}`);

    const info = screen.getByRole("region", { name: "Info" });
    expect(within(info).getByText("Voucher information")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Minimum Voucher Terms and Conditions" })).toBeNull();
  });

  it.each([null, undefined])(
    "shows the original ticker when the saved display symbol is %s",
    async (displaySymbol) => {
      state.displaySymbol = displaySymbol;
      state.legacySymbol = "COM";
      await renderInShell(<VoucherDesk voucherAddress={ADDRESS} />, `/vouchers/${ADDRESS}`);

      expect(screen.getByRole("heading", { level: 1, name: "Community voucher COM" })).toBeTruthy();
    },
  );

  it("keeps the fallback heading free of a ticker without Voucher detail", async () => {
    state.hasDetail = false;
    await renderInShell(<VoucherDesk voucherAddress={ADDRESS} />, `/vouchers/${ADDRESS}`);

    expect(screen.getByRole("heading", { level: 1, name: "Token" })).toBeTruthy();
  });
});

describe("Voucher desktop Wants section", () => {
  it("renders controller Wants immediately after Offerings and reports its completed count", async () => {
    await renderInShell(<VoucherDesk voucherAddress={ADDRESS} />, `/vouchers/${ADDRESS}`);
    const wants = screen.getByRole("region", { name: "Wants" });
    expect(wants.previousElementSibling?.getAttribute("aria-label")).toBe("Offerings");
    expect(
      within(wants)
        .getByRole("link", { name: /Repair a wheel/ })
        .getAttribute("href"),
    ).toBe("/wants/9");
    const nav = screen.getByRole("navigation", { name: "Voucher sections" });
    expect(await within(nav).findByRole("link", { name: "Wants 1" })).toBeTruthy();
    fireEvent.click(within(nav).getByRole("link", { name: "Wants 1" }));
    expect(document.activeElement).toBe(wants);
  });

  it("restores an explicit Wants section target from the resource URL", async () => {
    // jsdom doesn't lay out or scroll the page. Put the later sections below
    // the viewport line so the nav's next-frame scroll check sees the jump.
    const laterSections = new Set([
      "voucher-section-reviews",
      "voucher-section-posts",
      "voucher-section-activity",
    ]);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        return new DOMRect(0, laterSections.has(this.id) ? 500 : 0, 400, 400);
      },
    );
    await renderInShell(<VoucherDesk voucherAddress={ADDRESS} />, `/vouchers/${ADDRESS}?tab=wants`);
    const wants = screen.getByRole("region", { name: "Wants" });
    await waitFor(() => {
      expect(document.activeElement).toBe(wants);
      expect(screen.getByRole("link", { name: "Wants 1" }).getAttribute("aria-current")).toBe(
        "location",
      );
    });
  });
});

describe("Voucher desktop Holders section", () => {
  it("keeps the section private and puts it at the end of the owner navigation", async () => {
    const guest = await renderInShell(
      <VoucherDesk voucherAddress={ADDRESS} />,
      `/vouchers/${ADDRESS}`,
    );
    expect(screen.queryByRole("link", { name: "Holders" })).toBeNull();
    guest.unmount();

    state.hasHolderAccess = true;
    await renderInShell(<VoucherDesk voucherAddress={ADDRESS} />, `/vouchers/${ADDRESS}`);
    const section = screen.getByRole("region", { name: "Holders" });
    const nav = screen.getByRole("navigation", { name: "Voucher sections" });
    const target = within(nav).getByRole("link", { name: "Holders" });
    expect(within(nav).getAllByRole("link").at(-1)).toBe(target);
    expect(section.previousElementSibling?.getAttribute("aria-label")).toBe("Activity");
    fireEvent.click(target);
    expect(document.activeElement).toBe(section);
  });
});
