import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import {
  endSession,
  sessionEnded,
  hasLiveSession,
  isSessionExpired,
  useSessionClock,
} from "@clc/api/features/auth/session-clock";
import type { SessionResult } from "@clc/api/features/auth/client";
import { createAuthClient } from "@clc/api/features/auth/client";
import { createHttpClient } from "@clc/api/client/http-client";

const lifetime = 7200000;
const renewed = (sessionId = "web-token", after = lifetime): SessionResult => ({
  address: "0x123",
  chainId: 100,
  sessionId,
  expiresAt: new Date(Date.now() + after).toISOString(),
});
function mount(initial: SessionResult | null | undefined, app: "web" | "admin" = "web") {
  const client = {
    recordActivity: vi.fn().mockImplementation(async () => renewed(initial?.sessionId)),
  };
  const actions = { refresh: vi.fn(), expire: vi.fn(), replace: vi.fn() };
  const listener = vi.spyOn(window, "addEventListener");
  const hook = renderHook(
    (session: SessionResult | null | undefined) => useSessionClock(app, client, session, actions),
    { initialProps: initial },
  );
  const interact = async (type = "pointerdown") => {
    const callback = [...listener.mock.calls].reverse().find(([t]) => t === type)?.[1];
    if (typeof callback !== "function") throw new Error("No interaction handler");
    await Reflect.apply(callback, window, [{ isTrusted: true }]);
  };
  return { ...hook, ...client, ...actions, interact };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  window.localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.localStorage.clear();
});
it("expires an idle session even with synthetic clicks, passive refreshes and focus changes", () => {
  const session = renewed();
  const { recordActivity, expire, rerender } = mount(session);
  expect(hasLiveSession("web")).toBe(true);
  expect(hasLiveSession("admin")).toBe(false);
  vi.advanceTimersByTime(lifetime - 1);
  rerender({ ...session });
  window.dispatchEvent(new Event("focus"));
  window.dispatchEvent(new Event("pageshow"));
  window.dispatchEvent(new Event("click"));
  document.dispatchEvent(new Event("visibilitychange"));
  expect(recordActivity).not.toHaveBeenCalled();
  expect(expire).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(expire).toHaveBeenCalledTimes(1);
  expect(isSessionExpired("web")).toBe(true);
  expect(sessionEnded("web", session)).toBe(true);
  expect(sessionEnded("web", renewed("new"))).toBe(false);
});
it("renews only on real activity, throttles across renders and preserves the confirmed deadline offline", async () => {
  const s = mount(renewed());
  vi.advanceTimersByTime(300000);
  await s.interact("keydown");
  const result = renewed();
  expect(s.recordActivity).toHaveBeenCalledWith("web-token", expect.any(AbortSignal));
  expect(s.refresh).toHaveBeenCalledWith(result);
  s.rerender(result);
  await s.interact("wheel");
  expect(s.recordActivity).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(lifetime - 1);
  s.recordActivity.mockRejectedValueOnce(new Error("offline"));
  await s.interact("touchstart");
  expect(s.recordActivity).toHaveBeenCalledTimes(2);
  expect(s.expire).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(s.expire).toHaveBeenCalledTimes(1);
});
it("immediately clears when the server no longer recognizes a session", async () => {
  const s = mount(renewed());
  s.recordActivity.mockResolvedValue(null);
  await s.interact();
  expect(s.expire).toHaveBeenCalledTimes(1);
  expect(s.refresh).not.toHaveBeenCalled();
});
it("uses renewals and logout from other tabs while keeping Admin and Web separate", () => {
  const s = mount(renewed());
  const a = mount(renewed("admin-token"), "admin");
  vi.advanceTimersByTime(60000);
  localStorage.setItem(
    "clc.session.web",
    JSON.stringify({ id: "web-token", expires: Date.now() + lifetime }),
  );
  window.dispatchEvent(new StorageEvent("storage", { key: "clc.session.web" }));
  vi.advanceTimersByTime(lifetime - 60000);
  expect(a.expire).toHaveBeenCalledTimes(1);
  expect(s.expire).not.toHaveBeenCalled();
  expect(endSession("web")).toBe("web-token");
  window.dispatchEvent(new StorageEvent("storage", { key: "clc.session.web" }));
  expect(s.expire).toHaveBeenCalledTimes(1);
});
it("does not reinstate a session after logout while renewal is in flight", async () => {
  const s = mount(renewed());
  let finish!: (value: SessionResult) => void;
  s.recordActivity.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = s.interact();
  endSession("web");
  finish(renewed());
  await pending;
  expect(s.refresh).not.toHaveBeenCalled();
  expect(isSessionExpired("web")).toBe(true);
});
it("aborts pending activity when a different sign-in replaces the session", async () => {
  const s = mount(renewed());
  await s.interact();
  const signal = s.recordActivity.mock.calls[0]?.[1];
  localStorage.setItem(
    "clc.session.web",
    JSON.stringify({ id: "other", expires: Date.now() + lifetime }),
  );
  window.dispatchEvent(new StorageEvent("storage", { key: "clc.session.web" }));
  expect(s.replace).toHaveBeenCalledOnce();
  expect(signal.aborted).toBe(true);
  expect(s.expire).not.toHaveBeenCalled();
});
it("enforces saved expiry on reload while session verification is unavailable", () => {
  const first = mount(renewed());
  first.unmount();
  vi.advanceTimersByTime(lifetime - 1);
  const s = mount(undefined);
  vi.advanceTimersByTime(1);
  expect(s.expire).toHaveBeenCalledOnce();
  expect(first.expire).not.toHaveBeenCalled();
});
it("uses an in-memory deadline when browser storage is unavailable", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw Error("disabled");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error("disabled");
  });
  const s = mount(renewed());
  vi.advanceTimersByTime(lifetime);
  expect(s.expire).toHaveBeenCalledOnce();
});
it("sends Admin activity and guarded logout with the intended cookie selector", async () => {
  const fetchMock = vi.fn().mockImplementation(async () => new Response(null, { status: 204 }));
  const api = createAuthClient(
    createHttpClient({ baseUrl: "https://api.test", adminSession: true, fetch: fetchMock }),
  );
  const signal = new AbortController().signal;
  await expect(api.recordActivity("current", signal)).resolves.toBeNull();
  await api.logout("current");
  for (const suffix of ["session/activity", "logout"]) {
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/auth/" + suffix,
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        headers: expect.objectContaining({ "X-CLC-Client": "admin", "X-CLC-Session": "current" }),
      }),
    );
  }
});

it("respects an offline logout and never revives a session on a late verification", () => {
  localStorage.setItem("clc.session.web", JSON.stringify({ id: "web-token", expires: 0 }));
  const s = mount(renewed());
  expect(s.expire).toHaveBeenCalledOnce();
  expect(hasLiveSession("web")).toBe(false);
});
it("stops a request that finishes after the component has unmounted", async () => {
  const s = mount(renewed());
  const pending = s.interact();
  s.unmount();
  await pending;
  expect(s.refresh).not.toHaveBeenCalled();
  expect(s.recordActivity.mock.calls[0][1].aborted).toBe(true);
});
it("ignores unrelated storage changes and refuses an invalid deadline", () => {
  const s = mount({ ...renewed(), expiresAt: undefined });
  window.dispatchEvent(new StorageEvent("storage", { key: "theme" }));
  expect(s.expire).toHaveBeenCalledOnce();
  expect(hasLiveSession("web")).toBe(false);
});
