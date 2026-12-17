import type { SessionResult } from "@clc/api/features/auth/client";
import { hasLiveSession, sessionEnded } from "@clc/api/features/auth/session-clock";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { disconnect } from "wagmi/actions";

import { useSignOut } from "#/features/home/hooks/use-sign-out";
import { authSessionCacheOptions, authSessionQueryKey, useAuthStatus } from "./use-auth-status";
import {
  resetIdentityTransitionForTests,
  useIdentityTransitionTeardown,
} from "./use-identity-transition";
import { useWebSessionClock } from "./use-web-session-clock";

const { wallet, getSession, logout, disconnectWallet } = vi.hoisted(() => ({
  wallet: { address: undefined as `0x${string}` | undefined },
  getSession: vi.fn(),
  logout: vi.fn(),
  disconnectWallet: vi.fn(),
}));
vi.mock("wagmi", () => ({
  useConnection: () => ({ ...wallet, status: wallet.address ? "connected" : "disconnected" }),
  useDisconnect: () => ({ mutateAsync: disconnectWallet }),
}));
vi.mock("wagmi/actions", () => ({ disconnect: vi.fn().mockResolvedValue(undefined) }));
vi.mock("#/providers/web3-config", () => ({ wagmiConfig: {} }));
vi.mock("#/providers/auth-bootstrap", () => ({ useReconnectAttempted: () => true }));
vi.mock("#/lib/api/auth", () => ({ authClient: { getSession, logout } }));
vi.mock("#/components/nearby-catalog", () => ({ clearMarketDiscoveryArea: vi.fn() }));
vi.mock("#/features/notifications/recovery/identity-reset", () => ({
  resetNotificationIdentity: vi.fn(),
}));

const alice = "0xAbC";
const bob = "0xDef";
const aliceKey = [...authSessionQueryKey, alice.toLowerCase()];

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function session(address: string, sessionId: string): SessionResult {
  return {
    address,
    sessionId,
    chainId: 100,
    expiresAt: new Date(Date.now() + 7200000).toISOString(),
  };
}

afterEach(() => {
  resetIdentityTransitionForTests();
  localStorage.clear();
  vi.clearAllMocks();
});

async function openWallet({ fromSignup = false } = {}) {
  const cache = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  const first = session(alice, "first");
  wallet.address = alice;
  disconnectWallet.mockImplementation(async () => {
    wallet.address = undefined;
  });
  getSession.mockResolvedValue(first);
  if (fromSignup) {
    await cache.fetchQuery({ ...authSessionCacheOptions(alice), queryFn: async () => first });
  }
  const history = createMemoryHistory({
    initialEntries: ["/?tab=posts", "/?tab=settings&view=list#profile"],
  });
  const root = createRootRoute();
  const router = createRouter({
    history,
    routeTree: root.addChildren([createRoute({ getParentRoute: () => root, path: "/" })]),
  });
  await router.load();
  const hook = renderHook(
    () => {
      const auth = useAuthStatus();
      useIdentityTransitionTeardown();
      useWebSessionClock(auth);
      const { signOut } = useSignOut(auth.address?.toLowerCase() ?? "guest");
      return { auth, signOut };
    },
    {
      wrapper: ({ children }) => (
        <RouterContextProvider router={router}>
          <QueryClientProvider client={cache}>{children}</QueryClientProvider>
        </RouterContextProvider>
      ),
    },
  );
  await waitFor(() => expect(hook.result.current.auth.isAuthenticated).toBe(true));
  expect(hasLiveSession("web")).toBe(true);
  return { ...hook, cache, first, history };
}

it("waits for a new session when the same wallet signs in again without a reload", async () => {
  const { result, rerender, first, cache, history } = await openWallet();
  await act(() => result.current.signOut());
  rerender();
  expect(result.current.auth.state).toBe("guest");
  expect(logout).toHaveBeenCalledWith(first.sessionId);
  expect(sessionEnded("web", first)).toBe(true);
  await waitFor(() => expect(cache.getQueryState(aliceKey)).toBeUndefined());

  const check = deferred<SessionResult>();
  getSession.mockReturnValue(check.promise);
  wallet.address = alice;
  rerender();
  expect(result.current.auth.state).toBe("loading");
  expect(disconnect).not.toHaveBeenCalled();
  const next = session(alice, "second");
  check.resolve(next);
  await waitFor(() => expect(result.current.auth.session).toEqual(next));
  expect(result.current.auth.isAuthenticated).toBe(true);
  expect(hasLiveSession("web")).toBe(true);
  expect(history.location.href).toBe("/?tab=market&view=map");
  history.back();
  expect(history.location.href).toBe("/?tab=posts");
  history.forward();
  expect(history.location.href).toBe("/?tab=market&view=map");
  expect(getSession).toHaveBeenCalledTimes(2);
  expect(disconnect).not.toHaveBeenCalled();
});

it("rechecks a newly registered wallet after a direct A to B to A switch", async () => {
  const { result, rerender, cache } = await openWallet({ fromSignup: true });
  wallet.address = bob;
  getSession.mockResolvedValue(session(bob, "second"));
  rerender();
  await waitFor(() => expect(result.current.auth.session?.sessionId).toBe("second"));
  await waitFor(() => expect(cache.getQueryState(aliceKey)).toBeUndefined());
  wallet.address = alice;
  getSession.mockResolvedValue(session(alice, "third"));
  rerender();
  expect(result.current.auth.state).toBe("loading");
  await waitFor(() => expect(result.current.auth.session?.sessionId).toBe("third"));
  expect(disconnect).not.toHaveBeenCalled();
});

it("leaves the new wallet alone when the previous logout finishes late", async () => {
  const { result, rerender, history } = await openWallet();
  const pending = deferred<void>();
  logout.mockReturnValueOnce(pending.promise);
  let signingOut!: Promise<void>;
  act(() => {
    signingOut = result.current.signOut();
  });
  await waitFor(() => expect(result.current.auth.state).toBe("guest"));
  expect(history.location.href).toBe("/?tab=market&view=map");
  wallet.address = bob;
  const next = session(bob, "second");
  getSession.mockResolvedValue(next);
  rerender();
  await waitFor(() => expect(result.current.auth.session).toEqual(next));
  expect(history.location.href).toBe("/?tab=market&view=map");
  history.push("/?tab=wallet");
  await act(async () => {
    pending.resolve();
    await signingOut;
  });
  expect(history.location.href).toBe("/?tab=wallet");
  expect(result.current.auth.session).toEqual(next);
  expect(getSession).toHaveBeenCalledTimes(2);
});

it("drops the verified session even if the connector and server both fail to sign out", async () => {
  const { result, cache, first, history } = await openWallet();
  disconnectWallet.mockRejectedValueOnce(new Error("connector unavailable"));
  logout.mockRejectedValueOnce(new Error("offline"));
  await act(() => result.current.signOut());
  await waitFor(() => expect(result.current.auth.isAuthenticated).toBe(false));
  expect(sessionEnded("web", first)).toBe(true);
  expect(cache.getQueryData(aliceKey)).toBeNull();
  expect(history.location.href).toBe("/?tab=market&view=map");
  expect(getSession).toHaveBeenCalledOnce();
});

it("cancels an in-flight session refresh on sign-out and keeps unrelated cache entries", async () => {
  const { cache, result, first, rerender } = await openWallet();
  cache.setQueryData(["unrelated"], "keep");
  const check = deferred<SessionResult>();
  getSession.mockReturnValue(check.promise);
  act(() => result.current.auth.retry());
  const signal = getSession.mock.lastCall?.[0] as AbortSignal;
  expect(signal.aborted).toBe(false);
  logout.mockRejectedValueOnce(new Error("offline"));
  await act(() => result.current.signOut());
  rerender();
  expect(signal.aborted).toBe(true);
  await act(async () => check.resolve(first));
  await waitFor(() => expect(cache.getQueryState(aliceKey)).toBeUndefined());
  expect(cache.getQueryData(["unrelated"])).toBe("keep");
  expect(sessionEnded("web", first)).toBe(true);
});
