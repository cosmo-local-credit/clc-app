import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { disconnect } from "wagmi/actions";
import { clearMarketDiscoveryArea } from "#/components/nearby-catalog";
import { authSessionQueryKey, type AuthStatus } from "./use-auth-status";
import { useWebSessionClock } from "./use-web-session-clock";

vi.mock("wagmi/actions", () => ({ disconnect: vi.fn().mockResolvedValue(undefined) }));
vi.mock("#/providers/web3-config", () => ({ wagmiConfig: {} }));
const recordActivity = vi.hoisted(() => vi.fn());
vi.mock("#/lib/api/auth", () => ({ authClient: { recordActivity } }));
vi.mock("#/components/nearby-catalog", () => ({ clearMarketDiscoveryArea: vi.fn() }));
vi.mock("#/features/home/api/last-location-storage", () => ({ clearPersistedLocation: vi.fn() }));

const address = "0xAbC";
const key = [...authSessionQueryKey, address.toLowerCase()];
const session = () => ({
  address,
  chainId: 100,
  sessionId: "web",
  expiresAt: new Date(Date.now() + 7200000).toISOString(),
});
function mount() {
  const cache = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const current = session();
  cache.setQueryData(key, current);
  cache.setQueryData(["clc", "profile"], { address });
  cache.setQueryData(["address-book", address], ["recipient"]);
  const auth: AuthStatus = {
    state: "authenticated",
    session: current,
    address,
    chainId: 100,
    connectorId: undefined,
    isLoading: false,
    isAuthenticated: true,
    retrying: false,
    retry: vi.fn(),
    error: null,
    needsBackendSignin: false,
  };
  const listener = vi.spyOn(window, "addEventListener");
  const hook = renderHook((status: AuthStatus) => useWebSessionClock(status), {
    initialProps: auth,
    wrapper: ({ children }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>,
  });
  const activity = [...listener.mock.calls]
    .reverse()
    .find(([type]) => String(type) === "keydown")?.[1];
  if (typeof activity !== "function") throw Error("Missing key listener");
  return {
    ...hook,
    auth,
    cache,
    interact: () => Reflect.apply(activity, window, [{ isTrusted: true }]),
  };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  localStorage.clear();
  localStorage.setItem("clc_pk_raw", JSON.stringify("test-only"));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

it("renews just the active Web session and drops wallet data and the signer at expiry", async () => {
  const { cache, interact } = mount();
  const otherKey = [...authSessionQueryKey, "other"];
  const other = { ...session(), sessionId: "another" };
  cache.setQueryData(otherKey, other);
  vi.advanceTimersByTime(60000);
  const next = session();
  recordActivity.mockResolvedValueOnce(next);
  await interact();
  expect(cache.getQueryData(key)).toEqual(next);
  expect(cache.getQueryData(otherKey)).toEqual(other);
  vi.advanceTimersByTime(7200000 - 1);
  expect(disconnect).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(localStorage.getItem("clc_pk_raw")).toBeNull();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(clearMarketDiscoveryArea).toHaveBeenCalledWith(address.toLowerCase());
  expect(cache.getQueryData(key)).toBeNull();
  expect(cache.getQueryData(["clc", "profile"])).toBeUndefined();
  expect(cache.getQueryData(["address-book", address])).toBeUndefined();
});
it("clears a session rejected before its local deadline", () => {
  const { auth, rerender, cache } = mount();
  rerender({ ...auth, state: "connectedNoSession", session: null });
  expect(cache.getQueryData(key)).toBeNull();
  expect(disconnect).toHaveBeenCalledOnce();
});
it("clears the signer if the session check finishes before a suspended tab's timer runs", () => {
  const { auth, rerender, cache } = mount();
  vi.setSystemTime(Date.now() + 7200001);
  rerender({ ...auth, state: "connectedNoSession", session: null });
  expect(localStorage.getItem("clc_pk_raw")).toBeNull();
  expect(cache.getQueryData(["clc", "profile"])).toBeUndefined();
  expect(disconnect).toHaveBeenCalledOnce();
});
it("leaves the incoming wallet alone while the original session no longer matches", async () => {
  const { auth, rerender, interact } = mount();
  rerender({ ...auth, address: "0x123", state: "connectedNoSession" });
  await interact();
  vi.advanceTimersByTime(7200000);
  expect(recordActivity).not.toHaveBeenCalled();
  expect(disconnect).not.toHaveBeenCalled();
  expect(localStorage.getItem("clc_pk_raw")).toBeTruthy();
});

it("clears an expired session while the wallet is still reconnecting", () => {
  const { auth, rerender, cache } = mount();
  rerender({
    ...auth,
    state: "loading",
    isLoading: true,
    isAuthenticated: false,
    address: undefined,
    session: undefined,
  });
  vi.advanceTimersByTime(7200000);
  expect(disconnect).toHaveBeenCalledOnce();
  expect(cache.getQueryData(["clc", "profile"])).toBeUndefined();
  expect(clearMarketDiscoveryArea).not.toHaveBeenCalled();
});

it("reloads once when another tab replaces this session and keeps the new session intact", () => {
  mount();
  const key = "clc.session.web";
  const replacement = JSON.stringify({ id: "another-session", expires: Date.now() + 7200000 });
  localStorage.setItem(key, replacement);
  const tab = window;
  const reload = vi.fn();
  vi.stubGlobal("window", { location: { reload } });
  try {
    tab.dispatchEvent(new StorageEvent("storage", { key }));
    tab.dispatchEvent(new StorageEvent("storage", { key }));
  } finally {
    vi.stubGlobal("window", tab);
  }
  expect(reload).toHaveBeenCalledOnce();
  expect(localStorage.getItem(key)).toBe(replacement);
  expect(disconnect).not.toHaveBeenCalled();
});
