import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { authSessionQueryKey } from "#/features/auth/hooks/use-auth-status";
import { Route } from "./onboarding";

const { getSession, address } = vi.hoisted(() => ({
  getSession: vi.fn(),
  address: "0xaaaa000000000000000000000000000000000001",
}));

vi.mock("wagmi", () => ({ useConnection: () => ({ address, status: "connected" }) }));
vi.mock("#/providers/auth-bootstrap", () => ({ useReconnectAttempted: () => true }));
vi.mock("#/lib/api/auth", () => ({ authClient: { getSession } }));
vi.mock("#/features/onboarding/ui/sign-in-page", () => ({ SignInPage: () => <p>Sign in</p> }));
vi.mock("#/features/onboarding/ui/landing-page", () => ({ LandingPage: () => <p>Welcome</p> }));
vi.mock("#/features/onboarding/ui/onboarding-flow", () => ({
  OnboardingFlow: () => <p>Finish signup</p>,
}));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  getSession.mockReset();
});

async function openOnboarding(search: string) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const root = createRootRoute();
  const index = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => <p>Arrived</p>,
  });
  const onboarding = Route.update({ getParentRoute: () => root, path: "onboarding" } as never);
  const history = createMemoryHistory({ initialEntries: ["/", "/onboarding?" + search] });
  const go = vi.spyOn(history, "go");
  const replace = vi.spyOn(history, "replace");
  const router = createRouter({ routeTree: root.addChildren([index, onboarding]), history });
  await router.load();
  render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
  return { client, history, go, replace };
}

describe("session-driven onboarding exit", () => {
  it("waits for the matching wallet then replaces once, preserving the requested destination", async () => {
    getSession.mockResolvedValue({ address: "0xbbbb000000000000000000000000000000000002" });
    const dest = "/?tab=settings&view=map#profile";
    const { client, history, go, replace } = await openOnboarding(
      "step=signin&redirect=" + encodeURIComponent(dest),
    );
    await screen.findByText("Sign in");
    expect(history.location.pathname).toBe("/onboarding");
    getSession.mockResolvedValue({ address });
    await act(async () => {
      await client.invalidateQueries({ queryKey: authSessionQueryKey });
    });
    await screen.findByText("Arrived");
    expect(history.location.href).toBe(dest);
    expect(replace.mock.calls.filter(([path]) => path === dest)).toHaveLength(1);
    expect(go).not.toHaveBeenCalled();
  });

  it("restores an authenticated session in place with a safe default", async () => {
    getSession.mockResolvedValue({ address });
    const { history, go } = await openOnboarding("step=welcome&redirect=%2F%2Foutside.test");
    await screen.findByText("Arrived");
    expect(history.location.href).toBe("/");
    expect(go).not.toHaveBeenCalled();
  });

  it("keeps a single manual way forward if signup traversal stalls", async () => {
    getSession.mockResolvedValue(null);
    const { client, history, go, replace } = await openOnboarding("step=welcome");
    await screen.findByText("Welcome");
    await act(async () => history.push("/onboarding?step=save&redirect=%2F%3Ftab%3Dwallet"));
    await screen.findByText("Finish signup");

    go.mockImplementation(() => {});
    vi.useFakeTimers();
    await act(async () => {
      client.setQueriesData({ queryKey: authSessionQueryKey }, { address });
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(go).toHaveBeenCalledExactlyOnceWith(-2);
    expect(screen.getByRole("status").textContent).toBe("Loading…");
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    const button = screen.getByRole("button", { name: "Continue" });
    expect(history.location.pathname).toBe("/onboarding");
    vi.useRealTimers();
    fireEvent.click(button);
    await screen.findByText("Arrived");
    expect(history.location.href).toBe("/?tab=wallet");
    expect(replace).toHaveBeenCalledExactlyOnceWith("/?tab=wallet");
    expect(go).toHaveBeenCalledTimes(1);
  });

  it("leaves a user navigation alone if the matching session arrives late", async () => {
    let finishSession!: () => void;
    const session = new Promise<{ address: string }>((resolve) => {
      finishSession = () => resolve({ address });
    });
    getSession.mockReturnValue(session);
    const { history, go } = await openOnboarding("step=signin&redirect=%2F%3Ftab%3Dsettings");
    await waitFor(() => expect(getSession).toHaveBeenCalled());
    await act(async () => history.push("/?tab=market"));
    await screen.findByText("Arrived");
    await act(async () => finishSession());
    expect(history.location.href).toBe("/?tab=market");
    expect(go).not.toHaveBeenCalled();
  });
});
