import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BackendApiError } from "@clc/api/client/errors";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toDateTimeLocalValue } from "@clc/core/features/reports/logic";
import type { Want } from "@clc/core/features/wants/logic";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { WantFormPage } from "./want-form-page";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateAsAdmin: vi.fn(),
  editRecord: vi.fn(),
  reopen: vi.fn(),
  close: vi.fn(),
  remove: vi.fn(),
  mine: vi.fn(),
  auth: { role: "USER" },
  profile: {
    data: {
      email: "amina@example.test",
      phone: "+254700000000",
      geoLat: -1.286 as number | null,
      geoLng: 36.817 as number | null,
      locationName: "Nairobi Market" as string | null,
      country: "KE",
      avatarUrl: "https://storage.example/avatar.webp",
    },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  },
}));

const WANT: Want = {
  id: "7",
  name: "Bicycle repair",
  description: "Help repair a wheel",
  locationName: "Kisumu Market",
  geoLat: -0.0917,
  geoLng: 34.768,
  startsAt: "2026-10-24T08:00:00.000Z",
  expiresAt: null,
  status: "OPEN",
  state: "active",
  tags: ["Repair"],
  imageUrl: null,
  markerIcon: "question",
  markerColor: "orange",
  contactPermission: 1,
  contactText: null,
};

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("#/features/auth/hooks/use-auth-status", () => ({
  useAuthStatus: () => ({
    address: "0xabc",
    isAuthenticated: true,
    session: { role: mocks.auth.role, address: "0xabc" },
  }),
}));
vi.mock("#/features/auth/hooks/use-profile", () => ({ useAuthProfile: () => mocks.profile }));
vi.mock("#/hooks/use-resource-usage", () => ({
  useResourceUsage: () => ({
    data: { wants: { used: 0, limit: 3, unlimited: false, canCreate: true } },
    isPending: false,
    isError: false,
  }),
}));
vi.mock("#/hooks/use-deployment", () => ({
  tokenTagsQueryKey: ["deployments", "token-tags"],
  useTokenTags: () => ({ data: ["Repair"], isError: false }),
}));
vi.mock("#/lib/api/wants", () => ({
  wantsClient: {
    create: mocks.create,
    update: mocks.update,
    updateAsAdmin: mocks.updateAsAdmin,
    editRecord: mocks.editRecord,
    reopen: mocks.reopen,
    mine: mocks.mine,
    close: mocks.close,
    remove: mocks.remove,
  },
}));
vi.mock("#/components/resource-usage", () => ({
  ResourceUsage: () => null,
}));
vi.mock("#/components/wallet", () => ({ BackChevron: () => null }));
vi.mock("#/components/ui/image-upload-field", () => ({
  ImageUploadField: ({
    label,
    hint,
    value,
    onChange,
  }: {
    label: string;
    hint?: string;
    value: string | null;
    onChange: (value: string | null) => void;
  }) => (
    <div>
      <span>{label}</span>
      <span>{hint}</span>
      <output data-testid="want-image">{value ?? "marker"}</output>
      <button type="button" onClick={() => onChange(null)}>
        Clear picture
      </button>
    </div>
  ),
}));
vi.mock("#/components/ui/tag-combobox", () => ({
  TagCombobox: ({
    onValueChange,
    removeLabel,
  }: {
    onValueChange: (tags: string[]) => void;
    removeLabel: (tag: string) => string;
  }) => (
    <button type="button" onClick={() => onValueChange(["Repair", "Transport"])}>
      {removeLabel("Repair")}
    </button>
  ),
}));
vi.mock("#/components/ui/location-picker", () => ({
  LocationPicker: ({
    value,
    onChange,
    markerStyle,
  }: {
    value?: { locationName: string };
    onChange: (value: { lat: number; lng: number; locationName: string; country: string }) => void;
    markerStyle?: { icon: string; color: string };
  }) => (
    <div>
      <output data-testid="location">{value?.locationName ?? "none"}</output>
      <output data-testid="map-marker">{JSON.stringify(markerStyle)}</output>
      <button
        type="button"
        onClick={() =>
          onChange({ lat: -4.0435, lng: 39.6682, locationName: "Mombasa", country: "KE" })
        }
      >
        Choose Mombasa
      </button>
    </div>
  ),
}));

function renderForm(id?: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <WantFormPage id={id} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.navigate.mockReset().mockResolvedValue(undefined);
  mocks.create.mockReset().mockResolvedValue(WANT);
  mocks.update.mockReset().mockResolvedValue(WANT);
  mocks.updateAsAdmin.mockReset().mockResolvedValue(WANT);
  mocks.editRecord.mockReset().mockResolvedValue(WANT);
  mocks.auth.role = "USER";
  mocks.reopen.mockReset().mockResolvedValue(WANT);
  mocks.close.mockReset().mockResolvedValue(undefined);
  mocks.remove.mockReset().mockResolvedValue(undefined);
  mocks.mine.mockReset().mockResolvedValue({ wants: [WANT], first: 7, last: 7 });
  mocks.profile.data.email = "amina@example.test";
  mocks.profile.data.phone = "+254700000000";
  mocks.profile.data.geoLat = -1.286;
  mocks.profile.data.geoLng = 36.817;
  mocks.profile.data.locationName = "Nairobi Market";
  mocks.profile.isPending = false;
  mocks.profile.isError = false;
  mocks.profile.refetch.mockReset();
});

describe("Want form", () => {
  it("prefills the complete saved profile location and saves without contact information", async () => {
    renderForm();

    expect(screen.getByTestId("location").textContent).toBe("Nairobi Market");
    expect(
      screen.getByText(
        "The exact pin will be public. Choose a safe public meeting place, not a private home.",
      ),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Repair help" } });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "I need help fixing a wheel" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Want" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0]?.[0]).toMatchObject({
      contactText: null,
      shareEmail: false,
      sharePhone: false,
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.getByText(
        "Contact information is optional. Any contact details you select are visible to signed-in users. The Want's map pin and exact coordinates stay public.",
      ),
    ).toBeTruthy();
  });

  it("saves the selected location, profile contact permission, and default marker", async () => {
    renderForm();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Repair help" } });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "I need help fixing a wheel" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Choose Mombasa" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Repair" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Share my email" }));
    fireEvent.click(screen.getByRole("button", { name: "Create Want" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0]?.[0]).toMatchObject({
      name: "Repair help",
      description: "I need help fixing a wheel",
      location: { lat: -4.0435, lng: 39.6682, locationName: "Mombasa", country: "KE" },
      expiresAt: null,
      shareEmail: true,
      sharePhone: false,
      markerIcon: "question",
      markerColor: "orange",
      tags: ["Repair", "Transport"],
    });
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/wants/$wantId",
      params: { wantId: "7" },
      search: { from: "wallet" },
      replace: true,
    });
  });

  it("places the shared marker picker after the map and updates its live pin style", () => {
    renderForm();

    const map = screen.getByTestId("map-marker");
    const markerHeading = screen.getByText("Map pin");
    expect(
      map.compareDocumentPosition(markerHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(map.textContent).toBe('{"icon":"question","color":"orange"}');

    fireEvent.click(screen.getByRole("radio", { name: "Message" }));
    expect(screen.queryByRole("radio", { name: "Blue" })).toBeNull();
    expect(map.textContent).toBe('{"icon":"message","color":"orange"}');
  });

  it("uses the marker by default and snapshots the current profile image only when selected", async () => {
    renderForm();

    expect(screen.getByText("Leave empty to show the Want marker.")).toBeTruthy();
    expect(screen.getByTestId("want-image").textContent).toBe("marker");
    expect(
      screen.getByText(
        "This copies your current profile image. Later profile changes won't update this Want.",
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Use profile image" }));
    expect(screen.getByTestId("want-image").textContent).toBe(
      "https://storage.example/avatar.webp",
    );

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Repair help" } });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "I need help fixing a wheel" },
    });
    fireEvent.change(screen.getByLabelText("Contact instructions"), {
      target: { value: "Meet at the market" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Want" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0]?.[0].imageUrl).toBe("https://storage.example/avatar.webp");

    fireEvent.click(screen.getByRole("button", { name: "Clear picture" }));
    expect(screen.getByTestId("want-image").textContent).toBe("marker");
  });

  it("retains the Want location while editing instead of replacing it with the profile location", async () => {
    renderForm("7");

    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("Kisumu Market"));
    expect(
      screen.getByRole("checkbox", { name: "Share my email" }).getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("lets an admin edit contact instructions for a closed Want while leaving owner controls disabled", async () => {
    mocks.auth.role = "ADMIN";
    const closedWant = {
      ...WANT,
      ownerAddress: `0x${"a".repeat(40)}`,
      status: "CLOSED",
      state: "closed",
      contactText: "Meet by the gate",
    };
    mocks.editRecord.mockResolvedValue(closedWant);
    mocks.updateAsAdmin.mockResolvedValue(closedWant);
    renderForm("7");

    const instructions = await screen.findByLabelText("Contact instructions");
    const email = screen.getByRole("checkbox", { name: "Share owner's email" });
    expect(email.getAttribute("aria-checked")).toBe("true");
    expect(email.getAttribute("aria-disabled")).toBe("true");
    expect(screen.queryByRole("button", { name: "Save and reopen Want" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete Want" })).toBeNull();
    expect(mocks.mine).not.toHaveBeenCalled();

    fireEvent.change(instructions, { target: { value: "Meet at the market" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Want" }));
    await waitFor(() =>
      expect(mocks.updateAsAdmin).toHaveBeenCalledWith(
        "7",
        expect.objectContaining({
          name: WANT.name,
          contactText: "Meet at the market",
        }),
      ),
    );
    expect(mocks.reopen).not.toHaveBeenCalled();
  });

  it("handles an empty start date as validation instead of throwing", async () => {
    renderForm();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Repair help" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "A description" } });
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Contact instructions"), {
      target: { value: "Meet at the market" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Want" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Check the Want details.");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("shows loading and form failures, and retries both profile and owner data", async () => {
    mocks.profile.isPending = true;
    const view = renderForm("7");
    expect(screen.getByText("Loading Want…")).toBeTruthy();

    mocks.profile.isPending = false;
    mocks.profile.isError = true;
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <WantFormPage id="7" />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(mocks.profile.refetch).toHaveBeenCalled();
  });

  it("retries a failed profile read for create without looking up an existing Want", () => {
    mocks.profile.isError = true;
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(mocks.profile.refetch).toHaveBeenCalledOnce();
    expect(mocks.mine).not.toHaveBeenCalled();
    expect(mocks.editRecord).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Create Want" })).toBeNull();
  });

  it("lets the owner reopen a closed Want with unavailable contacts and blocks repeat submits", async () => {
    mocks.profile.data.email = "wallet@clc.local";
    mocks.profile.data.phone = "";
    const closed: Want = { ...WANT, status: "CLOSED", state: "closed", contactPermission: 3 };
    mocks.mine.mockResolvedValueOnce({ wants: [closed], first: 7, last: 7 });
    let complete!: (want: Want) => void;
    mocks.reopen.mockReturnValueOnce(
      new Promise<Want>((resolve) => {
        complete = resolve;
      }),
    );
    renderForm("7");

    const submit = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Save and reopen Want",
    });
    for (const name of ["Email unavailable", "Phone unavailable"]) {
      const permission = screen.getByRole("checkbox", { name });
      expect(permission.getAttribute("aria-disabled")).toBe("true");
      expect(permission.getAttribute("aria-checked")).toBe("false");
    }
    fireEvent.click(submit);
    await waitFor(() => expect(submit.getAttribute("aria-busy")).toBe("true"));
    fireEvent.submit(submit.form!);
    expect(mocks.reopen).toHaveBeenCalledExactlyOnceWith(
      "7",
      expect.objectContaining({ contactText: null, shareEmail: false, sharePhone: false }),
    );
    await act(async () => complete(WANT));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
  });

  it("requires an explicit location when the profile has none", async () => {
    mocks.profile.data.geoLat = null;
    mocks.profile.data.geoLng = null;
    mocks.profile.data.locationName = null;
    renderForm();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Repair help" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "A description" } });
    fireEvent.change(screen.getByLabelText("Contact instructions"), {
      target: { value: "Meet at the market" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Want" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Choose a location.");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("returns scheduled saves to the editor", async () => {
    mocks.create.mockResolvedValueOnce({ ...WANT, state: "scheduled" });
    renderForm();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Repair help" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "A description" } });
    fireEvent.change(screen.getByLabelText("Contact instructions"), {
      target: { value: "Meet at the market" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Share my phone number" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "No ending date" }));
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    fireEvent.change(screen.getByLabelText("Ends"), {
      target: { value: toDateTimeLocalValue(tomorrow) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Want" }));

    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: "/wallet/wants/$wantId/edit",
        params: { wantId: "7" },
        replace: true,
      }),
    );
    expect(mocks.create.mock.calls[0]?.[0]).toMatchObject({ sharePhone: true });
  });

  it("distinguishes quota failures from other save failures", async () => {
    mocks.create.mockRejectedValueOnce(new BackendApiError(429, "limit", "E11"));
    const first = renderForm();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Repair help" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "A description" } });
    fireEvent.change(screen.getByLabelText("Contact instructions"), {
      target: { value: "Meet at the market" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Want" }));
    expect(await screen.findByText(/Want limit reached/)).toBeTruthy();
    first.unmount();

    mocks.create.mockRejectedValueOnce(new Error("offline"));
    renderForm();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Repair help" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "A description" } });
    fireEvent.change(screen.getByLabelText("Contact instructions"), {
      target: { value: "Meet at the market" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Want" }));
    expect(await screen.findByText("Couldn't save this Want. Try again.")).toBeTruthy();
  });

  it("closes and deletes owned Wants from the edit form", async () => {
    renderForm("7");
    await screen.findByRole("button", { name: "Close Want" });

    fireEvent.click(screen.getByRole("button", { name: "Close Want" }));
    await waitFor(() => expect(mocks.close).toHaveBeenCalledWith("7"));
    fireEvent.click(screen.getByRole("button", { name: "Delete Want" }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith("7"));
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/",
      search: { tab: "wallet" },
      replace: true,
    });
  });

  it("surfaces lifecycle mutation failures", async () => {
    mocks.close.mockRejectedValueOnce(new Error("offline"));
    renderForm("7");
    fireEvent.click(await screen.findByRole("button", { name: "Close Want" }));
    expect(await screen.findByText("Couldn't save this Want. Try again.")).toBeTruthy();
  });
});
