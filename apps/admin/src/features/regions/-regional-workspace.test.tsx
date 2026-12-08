import { BackendApiError } from "@clc/api/client/errors";
import { regionKeys } from "@clc/api/features/regions/queries";
import type { Region } from "@clc/core/features/regions/logic";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";
import { RegionalWorkspace } from "./regional-workspace";

const { myRegions, logout } = vi.hoisted(() => ({ myRegions: vi.fn(), logout: vi.fn() }));
vi.mock("#/lib/api", () => ({
  clcApi: {
    auth: { logout },
    regions: { myRegions, listingReviews: async () => ({ reviews: [], next: null }) },
  },
}));
vi.mock("./region-map.lazy", () => ({
  RegionMap: ({ highlighted }: { highlighted: string[] }) => (
    <div>Selected regions: {highlighted.join(",")}</div>
  ),
}));

const VIEWER = "0x1111111111111111111111111111111111111111";
const BHUTAN: Region = {
  id: "1",
  name: "Bhutan",
  countryCode: "BTN",
  active: true,
  revision: 1,
  boundary: {
    type: "Polygon",
    coordinates: [
      [
        [88, 26],
        [92, 26],
        [92, 29],
        [88, 26],
      ],
    ],
  },
  poolApproval: false,
  assignedAdmins: [],
};

it("hides cached assignments during revalidation and recovers after revocation", async () => {
  const client = new QueryClient();
  client.setQueryData(regionKeys.mine(VIEWER), [BHUTAN], { updatedAt: 1 });
  myRegions
    .mockResolvedValueOnce([BHUTAN, { ...BHUTAN, id: "2", name: "Inactive", active: false }])
    .mockRejectedValueOnce(new BackendApiError(403, "Regional access changed"))
    .mockResolvedValueOnce([]);

  render(
    <QueryClientProvider client={client}>
      <RegionalWorkspace viewer={VIEWER} />
    </QueryClientProvider>,
  );

  expect(screen.queryByRole("button", { name: "Bhutan" })).toBeNull();
  const bhutan = await screen.findByRole("button", { name: "Bhutan" });
  expect(screen.queryByRole("button", { name: "Inactive" })).toBeNull();
  fireEvent.click(bhutan);
  expect(screen.getByText("Selected regions: 1")).toBeTruthy();

  await act(() => client.invalidateQueries({ queryKey: regionKeys.mine(VIEWER) }));
  const alert = await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: "Bhutan" })).toBeNull();
  expect(alert.textContent).toContain("Regional access changed");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("No active regions are assigned to you.")).toBeTruthy();
});

it("lets a regional operator with a custom boundary sign out and clears protected data", async () => {
  const client = new QueryClient();
  let finishSignOut = () => {};
  logout.mockReturnValueOnce(new Promise<void>((resolve) => (finishSignOut = resolve)));
  myRegions.mockResolvedValueOnce([{ ...BHUTAN, countryCode: null, name: "Mountain market" }]);
  render(
    <QueryClientProvider client={client}>
      <RegionalWorkspace viewer={VIEWER} />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Custom boundary")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Mountain market" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByRole("button", { name: "Signing out…" })).toHaveProperty(
    "disabled",
    true,
  );
  await act(async () => finishSignOut());
  expect(client.getQueryData(regionKeys.mine(VIEWER))).toBeUndefined();
  expect(logout).toHaveBeenCalledTimes(1);
});
