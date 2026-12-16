import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { mockNavigate, mockResolveProfileCountry, mockIPCamera, mockGetAvailability, mockSuggest } =
  vi.hoisted(() => ({
    mockNavigate: vi.fn(),
    mockResolveProfileCountry: vi.fn(),
    mockIPCamera: {
      current: { lat: -6.7924, lng: 39.2083, zoom: 11, source: "ip-city" as const },
    },
    mockGetAvailability: vi.fn(),
    mockSuggest: vi.fn(),
  }));

vi.mock("#/features/home/hooks/use-ip-camera", () => ({
  useIPCamera: () => ({ data: mockIPCamera.current }),
}));

// Uploads are offered only where the service is configured, and the test env has
// no VITE_STORAGE_URL, so the photo control is switched on explicitly here.
vi.mock("#/lib/api/storage", () => ({
  isStorageConfigured: true,
  storageClient: () => ({ upload: vi.fn() }),
}));

vi.mock("#/lib/api/identity", () => ({
  identityClient: { getAvailability: mockGetAvailability },
}));

vi.mock("#/lib/api/recipients", () => ({
  recipientsClient: { suggest: mockSuggest },
}));

vi.mock("#/lib/profile-currency", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#/lib/profile-currency")>();
  return { ...actual, resolveProfileCountry: mockResolveProfileCountry };
});

vi.mock("#/hooks/use-vocabulary", () => ({
  useUnitsOfAccount: () => ({
    data: [],
    isError: false,
    refetch: vi.fn(),
  }),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mockNavigate,
  useCanGoBack: () => false,
  useRouter: () => ({ history: { back: vi.fn() } }),
  Link: ({
    children,
    to,
    search,
  }: {
    children: React.ReactNode;
    to: string;
    search?: Record<string, unknown>;
  }) => {
    const qs =
      search && Object.keys(search).length > 0
        ? `?${new URLSearchParams(
            Object.entries(search).map(([k, v]) => [k, String(v)]),
          ).toString()}`
        : "";
    return <a href={`${to}${qs}`}>{children}</a>;
  },
}));

vi.mock("#/components/ui/step-progress", () => ({
  StepProgress: () => <div data-testid="step-progress" />,
}));

vi.mock("#/components/ui/phone-input", () => ({
  PhoneInputField: ({
    value,
    onChange,
    id,
    defaultCountry,
  }: {
    value: string;
    onChange: (v: string) => void;
    id?: string;
    defaultCountry?: string | null;
  }) => (
    <input
      data-testid="phone-input"
      data-default-country={defaultCountry ?? ""}
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Phone number"
    />
  ),
}));

vi.mock("#/components/ui/location-picker", () => ({
  LocationPicker: ({
    value,
    onChange,
    error,
    required,
    cameraHint,
  }: {
    value:
      | {
          lat: number;
          lng: number;
          locationName: string;
          country: string;
        }
      | undefined;
    onChange: (
      value:
        | {
            lat: number;
            lng: number;
            locationName: string;
            country: string;
          }
        | undefined,
    ) => void;
    error?: string;
    required?: boolean;
    cameraHint?: { lat: number; lng: number; zoom: number } | null;
  }) => (
    <div data-testid="location-picker">
      <span>{value?.locationName ?? "No location"}</span>
      <output data-testid="location-camera">
        {cameraHint?.lat},{cameraHint?.lng},{cameraHint?.zoom}
      </output>
      {required ? <span className="text-destructive">Required</span> : null}
      <input
        aria-label="Location"
        aria-invalid={Boolean(error)}
        aria-required={required || undefined}
      />
      <button
        type="button"
        onClick={() =>
          onChange({
            lat: -1.2921,
            lng: 36.8219,
            locationName: "Nairobi, Kenya",
            country: "KE",
          })
        }
      >
        choose location
      </button>
      {error ? <p>{error}</p> : null}
    </div>
  ),
}));

import type { ProfileInput } from "@clc/core/features/signup/logic";
import type { ProfilePage } from "#/lib/onboarding-search";
import { OnboardingProfileForm } from "./onboarding-profile-form";

const PHOTO = new File([new Uint8Array(8)], "me.jpg", { type: "image/jpeg" });

/** Plays the flow's part: Continue moves the page, as pushing a step would. */
function Harness({
  onNext,
  onRestart,
  initialValues,
  initialAvatarFile,
  startPage,
}: {
  onNext: (data: ProfileInput, avatarFile: File) => void;
  onRestart: () => void;
  initialValues?: ProfileInput;
  initialAvatarFile?: File;
  startPage: ProfilePage;
}) {
  const [page, setPage] = useState<ProfilePage>(startPage);
  return (
    <>
      <span data-testid="page">{page}</span>
      <button type="button" onClick={() => setPage("contact")}>
        to-contact
      </button>
      <OnboardingProfileForm
        page={page}
        onPage={setPage}
        onRestart={onRestart}
        onNext={onNext}
        progressTotal={5}
        initialValues={initialValues}
        initialAvatarFile={initialAvatarFile}
      />
    </>
  );
}

function renderForm(
  onNext: (data: ProfileInput, avatarFile: File) => void = vi.fn(),
  initialValues?: ProfileInput,
  initialAvatarFile?: File,
  {
    startPage = "profile",
    onRestart = vi.fn(),
  }: { startPage?: ProfilePage; onRestart?: () => void } = {},
) {
  return render(
    <Harness
      onNext={onNext}
      onRestart={onRestart}
      initialValues={initialValues}
      initialAvatarFile={initialAvatarFile}
      startPage={startPage}
    />,
  );
}

const page = () => screen.getByTestId("page").textContent;

async function pressContinue() {
  await waitFor(
    () => {
      expect(
        (screen.getByRole("button", { name: /continue/i }) as HTMLButtonElement).disabled,
      ).toBe(false);
    },
    { timeout: 2000 },
  );
  await act(async () => {
    fireEvent.submit(screen.getByRole("form"));
  });
}

const textbox = (name: RegExp | string) => screen.getByRole("textbox", { name });

/** Fills each page with the least it needs and continues past it. */
async function completeProfilePage(name = "Alice") {
  fireEvent.change(textbox(/^name$/i), { target: { value: name } });
  await pressContinue();
}
async function completeContactPage(email = "alice@example.com") {
  fireEvent.change(textbox(/email/i), { target: { value: email } });
  await pressContinue();
}

const PROFILE: ProfileInput = {
  name: "Alice",
  email: "alice@example.com",
  phone: "",
  preferredCurrency: "KES",
  bio: "Neighbourhood organiser",
  // The URL stub in beforeEach replaces the constructor zod's URL check uses.
  website: "",
  location: {
    lat: -1.2921,
    lng: 36.8219,
    locationName: "Nairobi, Kenya",
    country: "KE",
  },
};

beforeEach(() => {
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:preview"),
    revokeObjectURL: vi.fn(),
  });
  mockNavigate.mockClear();
  mockResolveProfileCountry.mockReset();
  mockResolveProfileCountry.mockResolvedValue("US");
  mockGetAvailability.mockReset();
  mockSuggest.mockReset();
  // A failed lookup leaves the handle blank, which is what these pages submit
  // unless a test asks for a suggestion.
  mockSuggest.mockRejectedValue(new Error("offline"));
  mockGetAvailability.mockResolvedValue({
    username: { available: true },
  });
});

describe("OnboardingProfileForm pages", () => {
  it("asks for the photo, name and username first, with sign-in one link away", () => {
    renderForm();
    expect(screen.getByRole("button", { name: /add a photo/i })).toBeTruthy();
    expect(textbox(/^name$/i)).toBeTruthy();
    expect(textbox(/^username$/i)).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /email/i })).toBeNull();
    expect(screen.queryByTestId("location-picker")).toBeNull();
    const signIn = screen.getByRole("link", { name: /go back to sign in/i });
    expect(signIn.getAttribute("href")).toContain("step=signin");
    expect(screen.getByRole("link", { name: "Back" })).toBeTruthy();
    expect(screen.getByTestId("step-progress")).toBeTruthy();
    expect(screen.getByRole("button", { name: /continue/i })).toBeTruthy();
  });

  it("asks for email, phone, website and bio on Contact", () => {
    renderForm(vi.fn(), PROFILE, PHOTO, { startPage: "contact" });
    expect(textbox(/email/i)).toBeTruthy();
    expect(screen.getByTestId("phone-input")).toBeTruthy();
    expect(textbox(/website/i)).toBeTruthy();
    expect(textbox(/bio/i)).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /^name$/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /go back to sign in/i })).toBeNull();
  });

  it("asks for the place on Location, with the currency as a row", () => {
    renderForm(vi.fn(), PROFILE, PHOTO, { startPage: "location" });
    expect(screen.getByTestId("location-picker")).toBeTruthy();
    expect(textbox("Location").getAttribute("aria-required")).toBe("true");
    const currency = screen.getByRole("button", { name: /preferred unit of account/i });
    expect(currency.textContent).toContain("KES");
    expect(screen.queryByRole("combobox", { name: /preferred unit of account/i })).toBeNull();
  });

  it("opens the unit-of-account picker in a sheet from its row", async () => {
    renderForm(vi.fn(), PROFILE, PHOTO, { startPage: "location" });
    fireEvent.click(screen.getByRole("button", { name: /preferred unit of account/i }));
    expect(await screen.findByRole("dialog", { name: "Preferred unit of account" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: /preferred unit of account/i })).toBeTruthy();
  });

  it("sends a later page opened with an empty form back to the start", () => {
    const onRestart = vi.fn();
    renderForm(vi.fn(), undefined, undefined, { startPage: "location", onRestart });
    expect(onRestart).toHaveBeenCalledOnce();
  });

  it("keeps a later page whose earlier pages are filled in", () => {
    const onRestart = vi.fn();
    renderForm(vi.fn(), PROFILE, PHOTO, { startPage: "location", onRestart });
    expect(onRestart).not.toHaveBeenCalled();
  });
});

describe("OnboardingProfileForm Continue", () => {
  it("focuses and centers the missing photo after an empty Continue", async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    renderForm();

    await pressContinue();

    const photo = screen.getByRole("button", { name: /add a photo/i });
    await waitFor(() => expect(document.activeElement).toBe(photo));
    expect(photo.getAttribute("aria-invalid")).toBe("true");
    expect(scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ block: "center", inline: "nearest" }),
    );
    expect(page()).toBe("profile");
  });

  it("focuses the name when a photo is present, with a short Required", async () => {
    renderForm(vi.fn(), undefined, PHOTO);

    await pressContinue();

    const name = textbox(/^name$/i);
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(name.parentElement?.textContent).toContain("Required");
    expect(screen.queryByText("Name is required")).toBeNull();
    expect(page()).toBe("profile");
  });

  it("keeps the specific validation message for a name that is too long", async () => {
    renderForm(vi.fn(), undefined, PHOTO);
    fireEvent.change(textbox(/^name$/i), { target: { value: "A".repeat(81) } });
    await pressContinue();
    expect(screen.getByText("Name must be 80 characters or fewer")).toBeTruthy();
    expect(page()).toBe("profile");
  });

  it("does not advance without a photo and says so once", async () => {
    renderForm();
    fireEvent.change(textbox(/^name$/i), { target: { value: "Alice" } });
    await pressContinue();
    expect(page()).toBe("profile");
    expect(screen.getByRole("alert").textContent).toBe("Required");
    expect(screen.getByRole("button", { name: /add a photo/i }).getAttribute("aria-invalid")).toBe(
      "true",
    );
  });

  it("moves on to Contact once the photo and name are in", async () => {
    renderForm(vi.fn(), undefined, PHOTO);
    await completeProfilePage();
    expect(page()).toBe("contact");
  });

  it("opens Contact without errors from the page before it", async () => {
    renderForm(vi.fn(), undefined, PHOTO);
    await completeProfilePage();
    expect(screen.queryByText("Provide an email or phone number")).toBeNull();
    expect(textbox(/email/i).getAttribute("aria-invalid")).toBe("false");
  });

  it("allows both contact fields to be skipped", async () => {
    const next = vi.fn();
    renderForm(next, undefined, PHOTO);
    await completeProfilePage();
    await pressContinue();
    expect(page()).toBe("location");
    fireEvent.click(screen.getByRole("button", { name: /choose location/i }));
    await pressContinue();
    expect(next.mock.calls[0]?.[0]).toMatchObject({ email: "", phone: "" });
  });

  it("blocks a consecutive-dot email and continues after it is corrected", async () => {
    renderForm(vi.fn(), undefined, PHOTO);
    await completeProfilePage();
    fireEvent.change(textbox(/email/i), { target: { value: "w..illruddick@gmail.com" } });
    await pressContinue();
    expect(page()).toBe("contact");
    expect(screen.getByText("Invalid email address")).toBeTruthy();

    fireEvent.change(textbox(/email/i), { target: { value: "w.illruddick@gmail.com" } });
    await pressContinue();
    expect(page()).toBe("location");
  });

  it("does not call onNext until a valid location is set", async () => {
    const mockOnNext = vi.fn();
    renderForm(mockOnNext, undefined, PHOTO);
    await completeProfilePage();
    await completeContactPage();
    expect(screen.queryByText(/choose a location/i)).toBeNull();

    await pressContinue();

    expect(mockOnNext).not.toHaveBeenCalled();
    expect(screen.getByText(/choose a location/i)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(textbox("Location")));
  });

  it("calls onNext with the whole validated profile from the last page", async () => {
    const mockOnNext = vi.fn();
    renderForm(mockOnNext, undefined, PHOTO);
    await completeProfilePage();
    await completeContactPage();
    fireEvent.click(screen.getByRole("button", { name: /choose location/i }));
    await pressContinue();

    expect(mockOnNext).toHaveBeenCalledWith(
      expect.objectContaining<Partial<ProfileInput>>({
        name: "Alice",
        email: "alice@example.com",
        preferredCurrency: "KES",
        bio: "",
        website: "",
        location: {
          lat: -1.2921,
          lng: 36.8219,
          locationName: "Nairobi, Kenya",
          country: "KE",
        },
      }),
      // The photo travels beside the validated profile: it cannot be part of it,
      // because profileSchema lives in @clc/core and cannot name a File.
      PHOTO,
    );
  });

  it("submits a normalized custom preferred unit of account", async () => {
    const mockOnNext = vi.fn();
    renderForm(mockOnNext, undefined, PHOTO);
    await completeProfilePage();
    await completeContactPage();
    fireEvent.click(screen.getByRole("button", { name: /choose location/i }));
    fireEvent.click(screen.getByRole("button", { name: /preferred unit of account/i }));

    const unit = await screen.findByRole("combobox", { name: /preferred unit of account/i });
    fireEvent.focus(unit);
    fireEvent.change(unit, { target: { value: "community   credits" } });
    fireEvent.click(screen.getByRole("button", { name: "Add “Community Credits”" }));
    await pressContinue();

    expect(mockOnNext).toHaveBeenCalledWith(
      expect.objectContaining<Partial<ProfileInput>>({
        preferredCurrency: "Community Credits",
      }),
      PHOTO,
    );
  });

  it("suggests a username from the name and submits a later edit", async () => {
    mockSuggest.mockResolvedValue("alice-1");
    const mockOnNext = vi.fn();
    renderForm(mockOnNext, undefined, PHOTO);
    fireEvent.change(textbox(/^name$/i), { target: { value: "Alice Example" } });

    const username = textbox(/^username$/i) as HTMLInputElement;
    expect(username.hasAttribute("aria-busy")).toBe(false);
    expect(mockSuggest).not.toHaveBeenCalled();
    fireEvent.blur(textbox(/^name$/i));
    await waitFor(() => expect(username.value).toBe("alice-1"));
    expect(mockSuggest).toHaveBeenCalledWith("alice-example", expect.any(AbortSignal));

    fireEvent.change(username, { target: { value: "custom-handle" } });
    fireEvent.change(textbox(/^name$/i), { target: { value: "Someone Else" } });
    await pressContinue();
    await completeContactPage();
    fireEvent.click(screen.getByRole("button", { name: /choose location/i }));
    await pressContinue();

    expect(mockOnNext).toHaveBeenCalledWith(
      expect.objectContaining<Partial<ProfileInput>>({ username: "custom-handle" }),
      PHOTO,
    );
    expect(mockSuggest).toHaveBeenCalledTimes(1);
  });

  it("submits a chosen username", async () => {
    const mockOnNext = vi.fn();
    renderForm(mockOnNext, undefined, PHOTO);
    fireEvent.change(textbox(/^username$/i), { target: { value: "alice-2" } });
    await completeProfilePage();
    await completeContactPage();
    fireEvent.click(screen.getByRole("button", { name: /choose location/i }));
    await pressContinue();

    expect(mockOnNext).toHaveBeenCalledWith(
      expect.objectContaining<Partial<ProfileInput>>({ username: "alice-2" }),
      PHOTO,
    );
  });

  it("stops suggesting a username once the person clears the suggestion", async () => {
    mockSuggest.mockResolvedValue("jane-doe");
    renderForm(vi.fn(), undefined, PHOTO);
    fireEvent.change(textbox(/^name$/i), { target: { value: "Jane Doe" } });
    const username = textbox(/^username$/i) as HTMLInputElement;
    await waitFor(() => expect(username.value).toBe("jane-doe"), { timeout: 2000 });

    fireEvent.change(username, { target: { value: "" } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700));
    });
    expect(username.value).toBe("");
    expect(mockSuggest).toHaveBeenCalledTimes(1);
  });

  it("omits a blank username so signup can assign one automatically", async () => {
    const mockOnNext = vi.fn();
    renderForm(mockOnNext, undefined, PHOTO);
    await completeProfilePage();
    expect(mockGetAvailability).not.toHaveBeenCalled();
    await completeContactPage();
    fireEvent.click(screen.getByRole("button", { name: /choose location/i }));
    await pressContinue();

    const submitted = mockOnNext.mock.calls[0]?.[0] as ProfileInput;
    expect(submitted).not.toHaveProperty("username");
  });

  it("allows shared email and phone without a contact lookup", async () => {
    renderForm(vi.fn(), undefined, PHOTO);
    await completeProfilePage();
    fireEvent.change(textbox(/email/i), { target: { value: "shared@example.org" } });
    fireEvent.change(screen.getByTestId("phone-input"), { target: { value: "+254700009184" } });
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(
      mockGetAvailability.mock.calls.every(([input]) =>
        Object.keys(input).every((k) => k === "username"),
      ),
    ).toBe(true);
    await pressContinue();
    expect(page()).toBe("location");
  });

  it("blocks an overlong username locally before asking about availability", async () => {
    renderForm(vi.fn(), { ...PROFILE, username: "a".repeat(81) }, PHOTO);
    await pressContinue();
    expect(screen.getByText("Username must contain 1–80 characters")).toBeTruthy();
    expect(page()).toBe("profile");
    expect(mockGetAvailability).not.toHaveBeenCalled();
  });

  it("blocks a resumed location step if the chosen username is now taken", async () => {
    mockGetAvailability.mockResolvedValue({ username: { available: false } });
    const next = vi.fn();
    renderForm(next, { ...PROFILE, username: "alice" }, PHOTO, { startPage: "location" });
    expect(await screen.findByText("That username is already taken")).toBeTruthy();
    expect((screen.getByRole("button", { name: /continue/i }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    await act(async () => {
      fireEvent.submit(screen.getByRole("form"));
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("disables Continue when the username is already taken", async () => {
    mockGetAvailability.mockResolvedValue({ username: { available: false } });
    renderForm(vi.fn(), undefined, PHOTO);
    fireEvent.change(textbox(/^username$/i), { target: { value: "Aude-Péronne" } });

    expect(await screen.findByText("That username is already taken")).toBeTruthy();
    expect((screen.getByRole("button", { name: /continue/i }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    await act(async () => {
      fireEvent.submit(screen.getByRole("form"));
    });
    expect(page()).toBe("profile");
  });

  it("keeps a username editable after a temporary availability failure", async () => {
    mockGetAvailability.mockRejectedValueOnce(new Error("offline"));
    renderForm(vi.fn(), undefined, PHOTO);
    fireEvent.change(textbox(/^username$/i), { target: { value: "alice-field" } });
    await waitFor(() =>
      expect(mockGetAvailability).toHaveBeenCalledWith(
        { username: "alice-field" },
        expect.anything(),
      ),
    );
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: /continue/i }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    expect(screen.queryByText("That username is already taken")).toBeNull();
  });
  it("does not check an invalid phone, and a failed lookup does not block Continue", async () => {
    renderForm(vi.fn(), undefined, PHOTO);
    await completeProfilePage();
    fireEvent.change(screen.getByTestId("phone-input"), { target: { value: "0112283384" } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(mockGetAvailability).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("phone-input"), { target: { value: "" } });
    mockGetAvailability.mockRejectedValue(new Error("offline"));
    fireEvent.change(textbox(/email/i), { target: { value: "alice@example.com" } });
    await pressContinue();
    expect(page()).toBe("location");
    expect(screen.queryByText(/already linked/i)).toBeNull();
  });

  it("allows a profile without contacts to resume at Location", () => {
    renderForm(vi.fn(), { ...PROFILE, email: "", phone: "" }, PHOTO, { startPage: "location" });
    expect(page()).toBe("location");
  });
});

describe("OnboardingProfileForm suggestions", () => {
  it("centres the empty location picker from the approximate camera without selecting it", async () => {
    const mockOnNext = vi.fn();
    renderForm(mockOnNext, undefined, PHOTO);
    await completeProfilePage();
    await completeContactPage();

    expect(screen.getByTestId("location-camera").textContent).toBe("-6.7924,39.2083,11");
    expect(screen.getByText("No location")).toBeTruthy();
    expect(mockOnNext).not.toHaveBeenCalled();
  });

  it("keeps a location currency when the network suggestion arrives later", async () => {
    let resolveNetworkCountry: (country: string) => void = () => undefined;
    mockResolveProfileCountry.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveNetworkCountry = resolve;
        }),
    );
    const mockOnNext = vi.fn();
    renderForm(mockOnNext, undefined, PHOTO);
    await completeProfilePage();
    await completeContactPage();
    fireEvent.click(screen.getByRole("button", { name: /choose location/i }));

    await act(async () => {
      resolveNetworkCountry("US");
    });
    await pressContinue();

    expect(mockOnNext).toHaveBeenCalledWith(
      expect.objectContaining<Partial<ProfileInput>>({ preferredCurrency: "KES" }),
      PHOTO,
    );
  });

  it("seeds the phone dialling code from the same country as the currency", async () => {
    renderForm(vi.fn(), undefined, PHOTO);
    await completeProfilePage();

    await waitFor(() =>
      expect(screen.getByTestId("phone-input").getAttribute("data-default-country")).toBe("US"),
    );

    // A chosen location beats the network hint for both fields.
    await completeContactPage();
    fireEvent.click(screen.getByRole("button", { name: /choose location/i }));
    fireEvent.click(screen.getByRole("button", { name: "to-contact" }));
    expect(screen.getByTestId("phone-input").getAttribute("data-default-country")).toBe("KE");
  });

  it("still seeds the dialling code when a currency was already chosen", async () => {
    const mockOnNext = vi.fn();
    renderForm(
      mockOnNext,
      {
        name: "",
        email: "",
        phone: "",
        location: undefined,
        preferredCurrency: "EUR",
        bio: "",
        website: "",
      } as unknown as ProfileInput,
      PHOTO,
    );
    await completeProfilePage();

    // A saved currency preference says nothing about which dialling code to
    // start on, so the network hint still reaches the phone field.
    await waitFor(() =>
      expect(screen.getByTestId("phone-input").getAttribute("data-default-country")).toBe("US"),
    );

    await completeContactPage();
    fireEvent.click(screen.getByRole("button", { name: /choose location/i }));
    await pressContinue();

    // A location picked afterwards does not override the chosen currency either.
    expect(mockOnNext).toHaveBeenCalledWith(
      expect.objectContaining<Partial<ProfileInput>>({ preferredCurrency: "EUR" }),
      PHOTO,
    );
  });
});

describe("OnboardingProfileForm value restoration", () => {
  it("puts saved values back on each page", async () => {
    renderForm(vi.fn(), PROFILE, PHOTO);
    expect((textbox(/^name$/i) as HTMLInputElement).value).toBe("Alice");
    await pressContinue();
    expect((textbox(/email/i) as HTMLInputElement).value).toBe("alice@example.com");
    await pressContinue();
    expect(screen.getByText("Nairobi, Kenya")).toBeTruthy();
  });

  it("falls back to empty defaults when no initialValues are given", () => {
    renderForm();
    expect((textbox(/^name$/i) as HTMLInputElement).value).toBe("");
  });
});

describe("OnboardingProfileForm photo", () => {
  it("marks the photo Required in muted text until Continue is pressed", () => {
    renderForm();
    const photoButton = screen.getByRole("button", { name: /add a photo/i });
    const note = photoButton.parentElement?.querySelector("p");
    expect(note?.textContent).toBe("Required");
    expect(note?.className).toContain("text-muted-foreground");
  });

  it("carries the chosen photo out with the validated profile", async () => {
    const mockOnNext = vi.fn();
    renderForm(mockOnNext);

    const photo = new File([new Uint8Array(8)], "me.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Choose a profile photo"), {
      target: { files: [photo] },
    });
    // Selection opens the frame; the photo reaches the form only once framed.
    await waitFor(() => expect(document.querySelector('[role="group"] img')).toBeTruthy());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Use photo" }));
    });

    await completeProfilePage();
    await completeContactPage();
    fireEvent.click(screen.getByRole("button", { name: /choose location/i }));
    await pressContinue();

    // Beside the profile, not inside it: the schema is shared with @clc/core and
    // cannot name a File. jsdom has no createImageBitmap, so the encode falls
    // back to the original file — which is the same object identity here.
    expect(mockOnNext).toHaveBeenCalledWith(expect.objectContaining({ name: "Alice" }), photo);
  });
});
