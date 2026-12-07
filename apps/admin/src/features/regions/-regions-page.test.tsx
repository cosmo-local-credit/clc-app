import { BackendApiError } from "@clc/api/client/errors";
import { regionKeys } from "@clc/api/features/regions/queries";
import type { Region } from "@clc/core/features/regions/logic";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { RegionsPage } from "./regions-page";

const ADDRESS = "0x2222222222222222222222222222222222222222";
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

const mock = vi.hoisted(() => ({
  sessionStatus: "authenticated",
  operatorRole: "ADMIN",
  list: vi.fn(),
  countries: vi.fn(),
  country: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  setAssignment: vi.fn(),
  grantTrust: vi.fn(),
  revokeTrust: vi.fn(),
  listUsers: vi.fn(),
}));

vi.mock("#/features/auth/admin-session", () => ({
  useAdminSession: () => ({
    status: mock.sessionStatus,
    operator: { role: mock.operatorRole, address: VIEWER },
  }),
}));
vi.mock("#/lib/api", () => ({
  clcApi: {
    regions: {
      ...mock,
      listSettings: async (signal: AbortSignal) => {
        const settings: unknown = await mock.list(signal);
        return Array.isArray(settings) ? { regions: settings } : settings;
      },
    },
    admin: { listUsers: mock.listUsers },
  },
}));
vi.mock("./region-map.lazy", () => ({
  RegionMap: ({ areas, highlighted }: { areas: Region[]; highlighted: string[] }) => (
    <div data-testid="region-map">
      {areas.length} areas · {highlighted.join(",")}
    </div>
  ),
}));

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RegionsPage />
    </QueryClientProvider>,
  );
  return client;
}

async function openRegion() {
  fireEvent.click(await screen.findByRole("button", { name: "Bhutan" }));
}

function lookupRegionalAdmin(address = ADDRESS) {
  fireEvent.change(screen.getByLabelText("Assign by wallet address"), {
    target: { value: address },
  });
  fireEvent.click(screen.getByRole("button", { name: "Find account" }));
}

describe("Global Regions console", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mock.sessionStatus = "authenticated";
    mock.operatorRole = "ADMIN";
    mock.list.mockResolvedValue([BHUTAN]);
    mock.countries.mockResolvedValue([{ code: "BTN", name: "Bhutan" }]);
    mock.country.mockResolvedValue({ code: "BTN", name: "Bhutan", boundary: BHUTAN.boundary });
  });

  it("waits for an authenticated operator before loading region settings", () => {
    mock.sessionStatus = "pending";
    mount();
    expect(screen.queryByRole("heading", { name: "Regions" })).toBeNull();
    expect(mock.list).not.toHaveBeenCalled();
  });

  it("retries a failed region list without mistaking it for an empty list", async () => {
    mock.list.mockRejectedValueOnce(new BackendApiError(403, "Region access changed"));
    mount();
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn’t load regions.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Bhutan" })).toBeTruthy();
  });

  it("distinguishes an unavailable Regions endpoint from an empty list", async () => {
    mock.list.mockRejectedValueOnce(new BackendApiError(404, "Not Found"));
    mount();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Regions are not available in this environment.");
    expect(screen.queryByText("No regions have been created.")).toBeNull();
    expect(screen.getByRole("button", { name: "Add region" })).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Bhutan" })).toBeTruthy();
  });

  it("lets a Global Admin preview and save Bhutan without assigning regional staff", async () => {
    mock.list.mockResolvedValueOnce([]);
    mock.create.mockResolvedValue(BHUTAN);
    mount();
    expect(await screen.findByText("No regions have been created.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add region" }));
    const select = await screen.findByRole("combobox", { name: "Country or territory" });
    fireEvent.change(select, { target: { value: "BTN" } });
    const reviewed = await screen.findByRole("checkbox", { name: "I have reviewed this boundary" });
    expect(mock.country).toHaveBeenCalledWith("BTN", expect.any(AbortSignal));
    expect(screen.getByLabelText("Region name")).toHaveProperty("value", "Bhutan");
    expect(screen.getByRole("button", { name: "Save region" })).toHaveProperty("disabled", true);

    fireEvent.click(reviewed);
    fireEvent.click(screen.getByRole("button", { name: "Save region" }));
    expect(
      await screen.findByText("No regional admins assigned. Global admins manage this region."),
    ).toBeTruthy();
    expect(screen.getByText("Pool listings · Automatic")).toBeTruthy();
    expect(mock.create).toHaveBeenCalledOnce();
    expect(mock.create.mock.calls[0]?.[0]).toMatchObject({
      name: "Bhutan",
      countryCode: "BTN",
      active: true,
      poolApproval: false,
    });
    expect(mock.setAssignment).not.toHaveBeenCalled();
  });

  it("can require Pool approval without an assignee while the other policies stay automatic", async () => {
    const updated = {
      ...BHUTAN,
      poolApproval: true,
      listingPolicies: { pool: "requiresApproval" },
      listingEditPolicies: { pool: "automatic" },
    };
    mock.list
      .mockResolvedValueOnce([{ ...BHUTAN, reviewableKinds: ["pool"] }])
      .mockResolvedValue([updated]);
    mock.update.mockResolvedValue(updated);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Bhutan" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit region" }));
    for (const kind of ["Catalogs", "Wants", "Vouchers", "Posts"]) {
      for (const name of [`${kind} new listings`, `${kind} edits`]) {
        expect(screen.getByRole("combobox", { name })).toHaveProperty("disabled", true);
      }
    }
    fireEvent.change(screen.getByRole("combobox", { name: "Pools new listings" }), {
      target: { value: "requiresApproval" },
    });
    expect(screen.getByText("Global admins will review")).toBeTruthy();
    const edits = screen.getByRole("combobox", { name: "Pools edits" });
    expect(edits).toHaveProperty("value", "inherit");
    fireEvent.change(edits, { target: { value: "automatic" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "I have reviewed this boundary" }));
    fireEvent.click(screen.getByRole("button", { name: "Save region" }));
    expect(await screen.findByText("Pool listings · Requires approval")).toBeTruthy();
    expect(mock.update).toHaveBeenCalledWith(
      BHUTAN.id,
      expect.objectContaining({
        revision: BHUTAN.revision,
        poolApproval: true,
        listingPolicies: { pool: "requiresApproval" },
        listingEditPolicies: { pool: "automatic" },
      }),
    );
  });

  it.each(["ADMIN", "SUPERADMIN"])(
    "enables both selectors for every advertised kind on the first region for %s",
    async (role) => {
      mock.operatorRole = role;
      mock.list.mockResolvedValueOnce({
        regions: [],
        reviewableKinds: ["pool", "voucher", "catalog", "post", "want"],
      });
      mock.create.mockResolvedValue(BHUTAN);
      mount();
      await screen.findByText("No regions have been created.");
      fireEvent.click(screen.getByRole("button", { name: "Add region" }));
      fireEvent.change(await screen.findByRole("combobox", { name: "Country or territory" }), {
        target: { value: "BTN" },
      });
      for (const kind of ["Pools", "Catalogs", "Wants", "Vouchers", "Posts"]) {
        const newPolicy = screen.getByRole("combobox", { name: `${kind} new listings` });
        const editPolicy = screen.getByRole("combobox", { name: `${kind} edits` });
        expect(newPolicy).toHaveProperty("disabled", false);
        expect(editPolicy).toHaveProperty("disabled", false);
        fireEvent.change(newPolicy, { target: { value: "requiresApproval" } });
        fireEvent.change(editPolicy, { target: { value: "automatic" } });
      }
      fireEvent.click(
        await screen.findByRole("checkbox", { name: "I have reviewed this boundary" }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Save region" }));
      await waitFor(() =>
        expect(mock.create).toHaveBeenCalledWith(
          expect.objectContaining({
            poolApproval: true,
            listingPolicies: {
              pool: "requiresApproval",
              voucher: "requiresApproval",
              want: "requiresApproval",
              catalog: "requiresApproval",
              post: "requiresApproval",
            },
            listingEditPolicies: {
              pool: "automatic",
              voucher: "automatic",
              want: "automatic",
              catalog: "automatic",
              post: "automatic",
            },
          }),
        ),
      );
    },
  );

  it("shows independent edit approval while preserving the older Pool listing setting", async () => {
    mock.list.mockResolvedValue([
      {
        ...BHUTAN,
        reviewableKinds: ["pool"],
        poolApproval: true,
        listingEditPolicies: { pool: "requiresApproval" },
      },
    ]);
    mount();
    await openRegion();
    expect(screen.getByText("Pool edits · Requires approval")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit region" }));
    expect(screen.getByRole("combobox", { name: "Pools new listings" })).toHaveProperty(
      "value",
      "requiresApproval",
    );
    expect(screen.getByRole("combobox", { name: "Pools edits" })).toHaveProperty(
      "value",
      "requiresApproval",
    );
  });

  it("looks up an active account and removes its trust only after confirmation", async () => {
    const grant = { id: "2", kind: "account", address: ADDRESS, username: "steward" };
    const unnamed = {
      id: "9",
      kind: "account",
      address: "0x3333333333333333333333333333333333333333",
      username: null,
    };
    const trusted = { ...BHUTAN, revision: 2, trustedAccounts: [grant, unnamed] };
    const revoked = { ...BHUTAN, revision: 3, trustedAccounts: [unnamed] };
    mock.list
      .mockResolvedValueOnce([{ ...BHUTAN, trustedAccounts: [unnamed] }])
      .mockResolvedValueOnce([trusted])
      .mockResolvedValue([revoked]);
    mock.listUsers.mockResolvedValue({
      users: [{ ethereumAddress: ADDRESS, username: "steward", status: "APPROVED" }],
    });
    mock.grantTrust.mockResolvedValue(trusted);
    mock.revokeTrust.mockResolvedValue(revoked);
    mount();
    await openRegion();
    const unnamedButton = `Remove trust for ${unnamed.address}`;
    expect(
      screen.getByRole("button", { name: unnamedButton }).closest("li")?.textContent,
    ).toContain("Account");
    const search = screen.getByRole("textbox", { name: "Trusted wallet address" });
    fireEvent.change(search, { target: { value: ADDRESS } });
    fireEvent.click(screen.getByRole("button", { name: "Find trusted account" }));
    fireEvent.click(await screen.findByRole("button", { name: "Trust account" }));
    await waitFor(() =>
      expect(mock.grantTrust).toHaveBeenCalledWith(BHUTAN.id, "account", ADDRESS),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Remove trust for steward" }));
    expect(mock.revokeTrust).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove trust for steward" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm removal" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Remove trust for steward" })).toBeNull(),
    );
    expect(mock.revokeTrust).toHaveBeenCalledWith(BHUTAN.id, "2");
    expect(screen.getByRole("button", { name: unnamedButton })).toBeTruthy();
  });

  it("sends a Safe to the server for verification without requiring an account lookup", async () => {
    const trusted = {
      ...BHUTAN,
      revision: 2,
      trustedAccounts: [{ id: "3", kind: "safe", address: ADDRESS, username: null }],
    };
    mock.list.mockResolvedValueOnce([BHUTAN]).mockResolvedValueOnce([trusted]);
    mock.grantTrust
      .mockRejectedValueOnce(
        new BackendApiError(409, "Safe verification is unavailable. Try again."),
      )
      .mockResolvedValueOnce(trusted);
    mock.listUsers.mockResolvedValue({ users: [] });
    mock.revokeTrust.mockResolvedValueOnce(BHUTAN);
    mount();
    await openRegion();
    const trustType = screen.getByRole("combobox", { name: "Trust type" });
    fireEvent.change(trustType, {
      target: { value: "safe" },
    });
    const verify = screen.getByRole<HTMLButtonElement>("button", { name: "Verify and trust Safe" });
    expect(verify).toHaveProperty("disabled", true);
    await act(async () => fireEvent.submit(verify.form!));
    expect(mock.grantTrust).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: "Trusted wallet address" }), {
      target: { value: ADDRESS },
    });
    fireEvent.click(verify);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Safe verification is unavailable",
    );
    expect(mock.grantTrust).toHaveBeenCalledWith(BHUTAN.id, "safe", ADDRESS);
    expect(mock.listUsers).not.toHaveBeenCalled();
    fireEvent.change(trustType, { target: { value: "account" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Find trusted account" }));
    expect(await screen.findByText("No account was found for this wallet.")).toBeTruthy();
    expect(mock.grantTrust).toHaveBeenCalledOnce();
    fireEvent.change(trustType, { target: { value: "safe" } });
    expect(screen.queryByText("No account was found for this wallet.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Verify and trust Safe" }));
    const remove = await screen.findByRole("button", { name: `Remove trust for ${ADDRESS}` });
    expect(screen.getByText(/^Safe$/)).toBeTruthy();
    fireEvent.click(remove);
    expect(
      screen.getByText(`Remove trust for ${ADDRESS}? Published listings stay visible.`),
    ).toBeTruthy();
    expect(mock.revokeTrust).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm removal" }));
    await waitFor(() => expect(mock.revokeTrust).toHaveBeenCalledWith(BHUTAN.id, "3"));
  });

  it("distinguishes failed, missing, and retiring account lookups without granting trust", async () => {
    const unknown = "0x3333333333333333333333333333333333333333";
    mock.listUsers
      .mockRejectedValueOnce(new Error("Account lookup unavailable"))
      .mockResolvedValueOnce({ users: [] })
      .mockResolvedValueOnce({
        users: [
          { ethereumAddress: ADDRESS, status: "APPROVED", lifecycle: "RETIREMENT_SCHEDULED" },
        ],
      });
    mount();
    await openRegion();
    const input = screen.getByRole("textbox", { name: "Trusted wallet address" });
    const find = screen.getByRole("button", { name: "Find trusted account" });
    fireEvent.change(input, { target: { value: VIEWER } });
    fireEvent.click(find);
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Account lookup unavailable",
    );
    fireEvent.change(input, { target: { value: unknown } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(find);
    expect(await screen.findByText("No account was found for this wallet.")).toBeTruthy();
    fireEvent.change(input, { target: { value: ADDRESS } });
    fireEvent.click(find);
    expect(await screen.findByText("Only approved active accounts can be trusted.")).toBeTruthy();
    expect(screen.getByText(ADDRESS)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Trust account" })).toBeNull();
    expect(mock.grantTrust).not.toHaveBeenCalled();
  });

  it("requires fresh review after a replacement country's failed preview is retried", async () => {
    const next = { code: "NPL", name: "Nepal", boundary: BHUTAN.boundary };
    mock.countries.mockResolvedValue([{ code: "BTN", name: "Bhutan" }, next]);
    mock.country
      .mockResolvedValueOnce({ code: "BTN", name: "Bhutan", boundary: BHUTAN.boundary })
      .mockRejectedValueOnce(new BackendApiError(404, "No boundary was found."))
      .mockResolvedValueOnce(next);
    mock.create.mockResolvedValue({ ...BHUTAN, countryCode: "NPL", name: "Nepal" });
    mount();

    await screen.findByRole("button", { name: "Bhutan" });
    fireEvent.click(screen.getByRole("button", { name: "Add region" }));
    const country = await screen.findByRole("combobox", { name: "Country or territory" });
    fireEvent.change(country, { target: { value: "BTN" } });
    const reviewLabel = "I have reviewed this boundary";
    fireEvent.click(await screen.findByRole("checkbox", { name: reviewLabel }));
    const save = screen.getByRole("button", { name: "Save region" });
    expect(save).toHaveProperty("disabled", false);

    fireEvent.change(country, { target: { value: "NPL" } });
    expect(screen.getByLabelText("Region name")).toHaveProperty("value", "Nepal");
    expect((await screen.findByRole("alert")).textContent).toContain("No boundary was found.");
    expect(screen.queryByRole("checkbox", { name: reviewLabel })).toBeNull();
    expect(save).toHaveProperty("disabled", true);
    expect(mock.create).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Retry boundary" }));
    expect(await screen.findByText("Country boundary · NPL")).toBeTruthy();
    const review = screen.getByRole("checkbox", { name: reviewLabel });
    expect(review).toHaveProperty("checked", false);
    expect(save).toHaveProperty("disabled", true);
    fireEvent.click(review);
    fireEvent.click(save);
    await waitFor(() =>
      expect(mock.create).toHaveBeenCalledWith(
        expect.objectContaining({ countryCode: "NPL", name: "Nepal" }),
      ),
    );
  });

  it("recovers the country directory and keeps a custom region name while choosing a country", async () => {
    mock.countries.mockRejectedValueOnce(new BackendApiError(403, "Directory unavailable"));
    mock.countries.mockResolvedValue([
      { code: "BTN", name: "Bhutan" },
      { code: "NPL", name: "Nepal" },
    ]);
    mount();
    await screen.findByRole("button", { name: "Bhutan" });
    fireEvent.click(screen.getByRole("button", { name: "Add region" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Directory unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry countries" }));
    const country = await screen.findByRole("combobox", { name: "Country or territory" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search countries" }), {
      target: { value: " btn " },
    });
    expect(screen.queryByRole("option", { name: "Nepal (NPL)" })).toBeNull();
    const name = screen.getByLabelText("Region name");
    fireEvent.change(name, { target: { value: "Bhutan marketplace" } });
    fireEvent.change(country, { target: { value: "BTN" } });
    expect(await screen.findByText("Country boundary · BTN")).toBeTruthy();
    expect(name).toHaveProperty("value", "Bhutan marketplace");
    fireEvent.click(screen.getByRole("checkbox", { name: "I have reviewed this boundary" }));
    const source = screen.getByRole("combobox", { name: "Boundary source" });
    fireEvent.change(source, { target: { value: "custom" } });
    fireEvent.change(screen.getByLabelText("Boundary file"), { target: { files: [] } });
    fireEvent.change(source, { target: { value: "country" } });
    expect(screen.getByRole("checkbox", { name: "I have reviewed this boundary" })).toHaveProperty(
      "checked",
      false,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Region name")).toBeNull();
    expect(mock.create).not.toHaveBeenCalled();
  });

  it("rejects an obsolete boundary upload and only saves the latest reviewed geometry", async () => {
    mock.create.mockResolvedValue({ ...BHUTAN, countryCode: null, name: "Custom region" });
    mount();
    await screen.findByRole("button", { name: "Bhutan" });
    fireEvent.click(screen.getByRole("button", { name: "Add region" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Boundary source" }), {
      target: { value: "custom" },
    });
    fireEvent.change(screen.getByLabelText("Region name"), { target: { value: "Custom region" } });
    const input = screen.getByLabelText("Boundary file");
    const old = new File([], "slow.geojson");
    let completeOldRead: (source: string) => void = () => {};
    const pending = new Promise<string>((resolve) => {
      completeOldRead = resolve;
    });
    vi.spyOn(old, "text").mockReturnValue(pending);
    fireEvent.change(input, { target: { files: [old] } });

    const invalid = new File(["{}"], "invalid.geojson");
    fireEvent.change(input, { target: { files: [invalid] } });
    expect((await screen.findByRole("alert")).textContent).toContain("closed polygon boundaries");
    await act(async () => completeOldRead(JSON.stringify(BHUTAN.boundary)));
    const save = screen.getByRole("button", { name: "Save region" });
    expect(save).toHaveProperty("disabled", true);
    expect(screen.queryByText("Uploaded custom boundary")).toBeNull();

    const boundary = {
      type: "Polygon",
      coordinates: [
        [
          [159, -19],
          [161, -19],
          [161, -17],
          [159, -19],
        ],
      ],
    };
    const valid = new File([JSON.stringify(boundary)], "correct.geojson");
    fireEvent.change(input, { target: { files: [valid] } });
    const review = await screen.findByRole("checkbox", { name: "I have reviewed this boundary" });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(save).toHaveProperty("disabled", true);
    fireEvent.click(review);
    fireEvent.click(save);
    await waitFor(() =>
      expect(mock.create).toHaveBeenCalledWith({
        countryCode: null,
        name: "Custom region",
        active: true,
        poolApproval: false,
        boundary,
      }),
    );
  });

  it("keeps the editor open and reports an overlap rejected by the server", async () => {
    mock.update.mockRejectedValue(new BackendApiError(409, "Active regions cannot overlap."));
    const client = mount();
    await openRegion();
    fireEvent.click(screen.getByRole("button", { name: "Edit region" }));
    fireEvent.change(screen.getByLabelText("Region name"), { target: { value: "Eastern Bhutan" } });
    act(() => {
      client.setQueryData(regionKeys.admin(VIEWER), { regions: [{ ...BHUTAN, revision: 2 }] });
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "I have reviewed this boundary" }));
    fireEvent.click(screen.getByRole("button", { name: "Save region" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Active regions cannot overlap.",
    );
    expect(mock.update).toHaveBeenCalledWith("1", expect.objectContaining({ revision: 1 }));
    expect(screen.getByLabelText("Region name")).toHaveProperty("value", "Eastern Bhutan");
  });

  it("requires confirmation before deactivating a region with assigned staff", async () => {
    mock.list.mockResolvedValue([
      { ...BHUTAN, assignedAdmins: [{ address: ADDRESS, username: "steward" }] },
    ]);
    let finishSave: (region: Region) => void = () => {};
    mock.update.mockReturnValue(new Promise<Region>((resolve) => (finishSave = resolve)));
    mount();
    await openRegion();
    fireEvent.click(screen.getByRole("button", { name: "Edit region" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "I have reviewed this boundary" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Active region" }));
    const save = screen.getByRole("button", { name: "Save region" });
    expect(save).toHaveProperty("disabled", true);
    fireEvent.submit(save.closest("form")!);
    expect(mock.update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: /deactivating this region/i }));
    fireEvent.click(save);
    expect(await screen.findByRole("button", { name: "Saving…" })).toHaveProperty("disabled", true);
    await waitFor(() =>
      expect(mock.update).toHaveBeenCalledWith(
        "1",
        expect.objectContaining({
          active: false,
          revision: 1,
          countryCode: "BTN",
          poolApproval: false,
        }),
      ),
    );
    await act(async () => finishSave({ ...BHUTAN, active: false, assignedAdmins: [] }));
  });

  it("only permits explicitly confirmed conversion of a Global Admin by a Superadmin", async () => {
    const account = {
      ethereumAddress: ADDRESS,
      username: "steward",
      role: "ADMIN",
      status: "APPROVED",
    };
    mock.listUsers.mockResolvedValue({ users: [account] });
    const updated = { ...BHUTAN, assignedAdmins: [{ address: ADDRESS, username: "steward" }] };
    mock.setAssignment.mockResolvedValue(updated);
    mock.list.mockResolvedValueOnce([BHUTAN]).mockResolvedValue([updated]);
    mock.operatorRole = "SUPERADMIN";
    mount();
    await openRegion();
    fireEvent.change(screen.getByLabelText("Assign by wallet address"), {
      target: { value: ADDRESS },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find account" }));
    const consent = await screen.findByRole("checkbox", {
      name: /replace this account’s global admin access/i,
    });
    expect(screen.getByRole("button", { name: "Assign regional admin" })).toHaveProperty(
      "disabled",
      true,
    );
    fireEvent.click(consent);
    fireEvent.click(screen.getByRole("button", { name: "Assign regional admin" }));
    expect(
      await screen.findByRole("button", { name: "Remove steward from the region" }),
    ).toBeTruthy();
    expect(mock.setAssignment).toHaveBeenCalledWith("1", ADDRESS, true, true);
  });

  it("cannot convert a Global Admin using an ordinary Global Admin session", async () => {
    mock.listUsers.mockResolvedValue({
      users: [{ ethereumAddress: ADDRESS, role: "ADMIN", username: "steward", status: "APPROVED" }],
    });
    mount();
    await openRegion();
    fireEvent.change(screen.getByLabelText("Assign by wallet address"), {
      target: { value: ADDRESS },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find account" }));
    expect(await screen.findByText("This account cannot be assigned by your role.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Assign regional admin" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(mock.setAssignment).not.toHaveBeenCalled();
  });

  it("recovers an account lookup and assigns an approved user without converting their role", async () => {
    mock.listUsers.mockRejectedValueOnce(new BackendApiError(503, "Accounts unavailable"));
    mock.listUsers.mockResolvedValue({
      users: [{ ethereumAddress: ADDRESS, role: "USER", name: "New steward", status: "APPROVED" }],
    });
    const updated = { ...BHUTAN, assignedAdmins: [{ address: ADDRESS, username: null }] };
    mock.setAssignment.mockImplementation(async () => {
      mock.list.mockResolvedValue([updated]);
      return updated;
    });

    mount();
    await openRegion();
    lookupRegionalAdmin();
    expect((await screen.findByRole("alert")).textContent).toContain("Accounts unavailable");
    expect(mock.setAssignment).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retry lookup" }));
    expect(await screen.findByText("New steward · USER · APPROVED")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Assign regional admin" }));
    expect(
      await screen.findByRole("button", { name: `Remove ${ADDRESS} from the region` }),
    ).toBeTruthy();
    expect(mock.setAssignment).toHaveBeenCalledExactlyOnceWith("1", ADDRESS, true, false);
    expect(screen.getByLabelText("Assign by wallet address")).toHaveProperty("value", "");
  });

  it("does not assign an unknown, inactive, or already assigned account", async () => {
    const other = "0x3333333333333333333333333333333333333333";
    const assigned = { ethereumAddress: ADDRESS, role: "REGIONAL_ADMIN", status: "APPROVED" };
    mock.list.mockResolvedValue([
      { ...BHUTAN, assignedAdmins: [{ address: ADDRESS, username: "steward" }] },
    ]);
    mock.listUsers
      .mockResolvedValueOnce({ users: [] })
      .mockResolvedValueOnce({
        users: [
          {
            ethereumAddress: other,
            role: "USER",
            status: "APPROVED",
            lifecycle: "RETIRING",
            name: "Retiring account",
          },
        ],
      })
      .mockResolvedValue({ users: [{ ...assigned, username: "steward" }] });
    mount();
    await openRegion();

    lookupRegionalAdmin("0x4444444444444444444444444444444444444444");
    expect(await screen.findByText("No account matches this wallet address.")).toBeTruthy();
    lookupRegionalAdmin(other);
    expect(await screen.findByRole("button", { name: "Assign regional admin" })).toHaveProperty(
      "disabled",
      true,
    );
    lookupRegionalAdmin();
    expect(await screen.findByText("Already assigned to this region.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Assign regional admin" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(mock.setAssignment).not.toHaveBeenCalled();
  });

  it("keeps a regional assignment until confirmed removal succeeds", async () => {
    mock.list.mockResolvedValue([
      { ...BHUTAN, assignedAdmins: [{ address: ADDRESS, username: "steward" }] },
    ]);
    mock.setAssignment
      .mockRejectedValueOnce(new BackendApiError(409, "Assignment changed"))
      .mockImplementationOnce(async () => {
        mock.list.mockResolvedValue([BHUTAN]);
        return BHUTAN;
      });
    mount();
    await openRegion();
    const remove = screen.getByRole("button", { name: "Remove steward from the region" });
    fireEvent.click(remove);
    fireEvent.click(screen.getByRole("button", { name: "Keep assignment" }));
    expect(mock.setAssignment).not.toHaveBeenCalled();

    fireEvent.click(remove);
    fireEvent.click(screen.getByRole("button", { name: "Confirm removal" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Assignment changed");
    expect(screen.getByRole("button", { name: "Remove steward from the region" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm removal" }));
    expect(await screen.findByText(/no regional admins assigned/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirm removal" })).toBeNull();
    expect(mock.setAssignment).toHaveBeenCalledTimes(2);
    expect(mock.setAssignment).toHaveBeenLastCalledWith("1", ADDRESS, false, false);
  });

  it("finds an inactive custom boundary and keeps staff controls read-only", async () => {
    mock.list.mockResolvedValue([
      BHUTAN,
      {
        ...BHUTAN,
        id: "2",
        name: "Mountain market",
        countryCode: null,
        active: false,
        assignedAdmins: [{ address: ADDRESS, username: null }],
      },
    ]);
    mount();
    await screen.findByRole("button", { name: "Mountain market" });
    const search = screen.getByRole("searchbox", { name: "Find a region" });
    fireEvent.change(search, { target: { value: "mismatch" } });
    expect(screen.getByText("No regions match these filters.")).toBeTruthy();
    fireEvent.change(search, { target: { value: "btn" } });
    expect(screen.getByRole("button", { name: "Bhutan" })).toBeTruthy();
    fireEvent.change(search, { target: { value: "mountain" } });
    fireEvent.click(screen.getByText("Inactive"));
    expect(screen.getByRole("heading", { name: "Mountain market" })).toBeTruthy();
    expect(screen.getAllByText("Custom boundary")).toHaveLength(2);
    expect(screen.queryByLabelText("Assign by wallet address")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Remove .* from the region$/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Edit region" }));
    expect(screen.getByText("Uploaded custom boundary")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save region" })).toHaveProperty("disabled", true);
  });

  it("filters the map to regions assigned to the selected staff member", async () => {
    mock.list.mockResolvedValue([
      { ...BHUTAN, assignedAdmins: [{ address: ADDRESS, username: "steward" }] },
      {
        ...BHUTAN,
        id: "2",
        name: "Another region",
        assignedAdmins: [{ address: "0x3333333333333333333333333333333333333333", username: null }],
      },
    ]);
    mount();
    await screen.findByRole("button", { name: "Another region" });
    fireEvent.change(screen.getByRole("combobox", { name: "Show regions assigned to" }), {
      target: { value: ADDRESS },
    });
    expect(screen.queryByRole("button", { name: "Another region" })).toBeNull();
    expect(screen.getByTestId("region-map").textContent).toContain("1 areas · 1");
  });
});
