import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import {
  adminSessionQueryKey,
  useAdminSession,
  useAdminSessionClock,
  useAdminSignOut,
} from "./admin-session";
import { getOperatorKey, useOperatorKeyStore } from "./operator-key";

const { recordActivity, logout, getSession } = vi.hoisted(() => ({
  getSession: vi.fn(),
  recordActivity: vi.fn(),
  logout: vi.fn(),
}));
vi.mock("#/lib/api", () => ({ clcApi: { auth: { recordActivity, logout, getSession } } }));

const protectedKey = ["clc", "users"];
const operator = () => ({
  sessionId: "desk",
  role: "ADMIN",
  address: "0xabcd",
  chainId: 100,
  expiresAt: new Date(Date.now() + 7200000).toISOString(),
});
function setup() {
  const cache = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const current = operator();
  cache.setQueryData(adminSessionQueryKey, current);
  cache.setQueryData(protectedKey, ["private"]);
  const listener = vi.spyOn(window, "addEventListener");
  const hook = renderHook(
    () => {
      useAdminSessionClock(current);
      return useAdminSignOut();
    },
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={cache}>{children}</QueryClientProvider>
      ),
    },
  );
  const onClick = [...listener.mock.calls].reverse().find(([type]) => type === "click")?.[1];
  if (typeof onClick !== "function") throw new Error("No click handler");
  return { cache, ...hook, interact: () => Reflect.apply(onClick, window, [{ isTrusted: true }]) };
}
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  useOperatorKeyStore
    .getState()
    .adoptPrivateKey("0x1111111111111111111111111111111111111111111111111111111111111111");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  useOperatorKeyStore.getState().clear();
  localStorage.clear();
});
it("removes the operator signer and the private cache on idle expiry", () => {
  const { cache } = setup();
  expect(getOperatorKey()).toBeTruthy();
  vi.advanceTimersByTime(7200000);
  expect(getOperatorKey()).toBeNull();
  expect(useOperatorKeyStore.getState().key).toBeNull();
  expect(cache.getQueryData(adminSessionQueryKey)).toBeNull();
  expect(cache.getQueryData(protectedKey)).toBeUndefined();
});
it("retains data on ordinary renewal and discards privileged rows when the role changes", async () => {
  const { cache, interact } = setup();
  recordActivity.mockResolvedValueOnce(operator());
  await interact();
  expect(cache.getQueryData(protectedKey)).toEqual(["private"]);
  vi.advanceTimersByTime(60000);
  const changed = { ...operator(), role: "USER" };
  recordActivity.mockResolvedValueOnce(changed);
  await interact();
  expect(cache.getQueryData(adminSessionQueryKey)).toEqual(changed);
  expect(cache.getQueryData(protectedKey)).toBeUndefined();
});
it("does not reset a replacement operator when an old sign-out finishes late", async () => {
  vi.useRealTimers();
  const { cache, result } = setup();
  let finish!: () => void;
  logout.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  await act(async () => {
    const pending = result.current.mutateAsync();
    await waitFor(() => expect(logout).toHaveBeenCalledOnce());
    expect(logout).toHaveBeenCalledWith("desk");
    expect(cache.getQueryData(adminSessionQueryKey)).toBeNull();
    expect(getOperatorKey()).toBeNull();
    const next = { ...operator(), sessionId: "second" };
    cache.setQueryData(adminSessionQueryKey, next);
    cache.setQueryData(protectedKey, ["new"]);
    finish();
    await pending;
    expect(cache.getQueryData(adminSessionQueryKey)).toEqual(next);
    expect(cache.getQueryData(protectedKey)).toEqual(["new"]);
  });
});

it("discards a delayed session response for an operator already signed out in another tab", async () => {
  vi.useRealTimers();
  const cache = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const current = operator();
  cache.setQueryData(adminSessionQueryKey, current, { updatedAt: Date.now() - 60000 });
  cache.setQueryData(protectedKey, ["private"]);
  localStorage.setItem("clc.session.admin", JSON.stringify({ id: current.sessionId, expires: 0 }));
  getSession.mockResolvedValueOnce(current);
  const { result } = renderHook(useAdminSession, {
    wrapper: ({ children }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>,
  });
  await waitFor(() => expect(result.current.status).toBe("unauthenticated"));
  expect(cache.getQueryData(protectedKey)).toBeUndefined();
  expect(getOperatorKey()).toBeNull();
});

it("reloads once when another tab replaces this session and keeps the new session intact", () => {
  setup();
  const key = "clc.session.admin";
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
  expect(getOperatorKey()).toBeTruthy();
});
