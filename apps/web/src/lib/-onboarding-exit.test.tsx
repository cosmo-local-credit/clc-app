import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createOnboardingExit } from "./onboarding-exit";

const onboarding = createOnboardingExit();

afterEach(() => {
  onboarding.reset();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("sign-in history", () => {
  it.each(["welcome", "signin", "profile", "card", "save", "link"] as const)(
    "replaces a resumed %s visit exactly once without going Back",
    (step) => {
      const history = createMemoryHistory({ initialEntries: ["/?tab=settings"] });
      const go = vi.spyOn(history, "go");
      const replace = vi.spyOn(history, "replace");
      const dest = "/wallet/send?address=example#amount";
      history.push("/onboarding?step=" + step);
      onboarding.noteRoot(history);
      onboarding.exit({ history, dest, step });
      expect(history.location.href).toBe(dest);

      // The desktop shell can remount an old outlet after the URL already changed.
      const remounted = createOnboardingExit();
      remounted.noteRoot(history);
      remounted.exit({ history, dest: "/", step });
      expect(go).not.toHaveBeenCalled();
      expect(replace).toHaveBeenCalledTimes(1);
      expect(history.location.href).toBe(dest);
      history.back();
      expect(history.location.href).toBe("/?tab=settings");
      history.forward();
      expect(history.location.href).toBe(dest);
    },
  );

  it("never rewinds after switching from signup to an existing account", () => {
    const history = createMemoryHistory({ initialEntries: ["/", "/onboarding"] });
    const go = vi.spyOn(history, "go");
    onboarding.noteRoot(history);
    history.push("/onboarding?step=profile");
    history.replace("/onboarding?step=signin");
    onboarding.exit({ history, dest: "/", step: "signin" });
    expect(go).not.toHaveBeenCalled();
    expect(history.location.href).toBe("/");
  });
});

describe("onboarding exit history drain", () => {
  it("notes the first onboarding entry index once per visit", () => {
    const history = createMemoryHistory({
      initialEntries: ["/", "/onboarding?step=welcome"],
    });
    onboarding.noteRoot(history);
    const root = onboarding.getRootIndex();
    expect(root).toBe(history.location.state.__TSR_index);

    history.push("/onboarding?step=profile");
    onboarding.noteRoot(history);
    expect(onboarding.getRootIndex()).toBe(root);
  });

  it("goes back before the root then pushes dest via history.push", () => {
    const history = createMemoryHistory({ initialEntries: ["/"] });
    history.push("/onboarding?step=welcome");
    onboarding.noteRoot(history);
    history.push("/onboarding?step=profile");
    history.push("/onboarding?step=card");

    onboarding.exit({ history, dest: "/", step: "card" });

    expect(history.location.pathname).toBe("/");
    expect(onboarding.getRootIndex()).toBeNull();
  });

  it("is idempotent — a second concurrent exit is ignored", () => {
    const history = createMemoryHistory({ initialEntries: ["/"] });
    history.push("/onboarding?step=welcome");
    onboarding.noteRoot(history);
    history.push("/onboarding?step=card");

    onboarding.exit({ history, dest: "/", step: "card" });
    expect(onboarding.isExitInProgress()).toBe(true);
    const hrefAfterFirst = history.location.href;

    onboarding.exit({ history, dest: "/wallet", step: "card" });
    // Still at first exit destination; second call is a no-op.
    expect(history.location.href).toBe(hrefAfterFirst);
  });

  it("deep-link root (index 0): replace+push truncates Forward onboarding steps", () => {
    const history = createMemoryHistory({
      initialEntries: ["/onboarding?step=welcome"],
    });
    onboarding.noteRoot(history);
    history.push("/onboarding?step=profile");
    history.push("/onboarding?step=card");

    onboarding.exit({ history, dest: "/", step: "card" });

    expect(history.location.pathname).toBe("/");
    history.forward();
    expect(history.location.href).not.toContain("step=profile");
    expect(history.location.href).not.toContain("step=card");
  });

  function signupHistory() {
    vi.useFakeTimers();
    const history = createMemoryHistory({ initialEntries: ["/", "/onboarding"] });
    onboarding.noteRoot(history);
    history.push("/onboarding?step=profile");
    history.push("/onboarding?step=link");
    return history;
  }

  it.each([100, 1250, 5000, 10000])("waits for a single traversal delayed by %i ms", (delay) => {
    const history = signupHistory();
    const traverse = history.go;
    const go = vi.spyOn(history, "go").mockImplementation((delta) => {
      setTimeout(() => traverse(delta), delay);
    });
    const push = vi.spyOn(history, "push");
    const replace = vi.spyOn(history, "replace");
    onboarding.exit({ history, dest: "/wallet", step: "link" });
    vi.advanceTimersByTime(delay - 1);
    expect(history.location.href).toBe("/onboarding?step=link");
    onboarding.exit({ history, dest: "/", step: "link" });
    vi.advanceTimersByTime(1);
    expect(go).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledExactlyOnceWith("/wallet");
    expect(replace).not.toHaveBeenCalled();
    expect(history.location.href).toBe("/wallet");
    history.back();
    expect(history.location.href).toBe("/");
    history.forward();
    expect(history.location.href).toBe("/wallet");
  });

  it("offers manual recovery without queuing more Back operations", () => {
    const history = signupHistory();
    const go = vi.spyOn(history, "go").mockImplementation(() => {});
    const replace = vi.spyOn(history, "replace");
    onboarding.exit({ history, dest: "/wallet", step: "link" });
    vi.advanceTimersByTime(30000);
    expect(history.location.href).toBe("/onboarding?step=link");
    const recover = onboarding.getPending()?.recover;
    expect(recover).toBeDefined();
    recover?.();
    recover?.();
    expect(go).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledExactlyOnceWith("/wallet");
    expect(history.location.href).toBe("/wallet");
  });

  it.each(["delivered", "missed"])(
    "ignores an old recovery action when the navigation event is %s",
    (notification) => {
      const history = signupHistory();
      vi.spyOn(history, "go").mockImplementation(() => {});
      onboarding.exit({ history, dest: "/wallet", step: "link" });
      vi.advanceTimersByTime(10000);
      const recover = onboarding.getPending()?.recover;
      expect(recover).toBeDefined();
      if (notification === "missed") history.subscribers.clear();
      history.push("/settings/profile");
      recover?.();
      expect(onboarding.getPending()).toBeNull();
      expect(history.location.href).toBe("/settings/profile");
    },
  );

  it("falls back to replacement if the browser lost the history index", () => {
    const history = signupHistory();
    const go = vi.spyOn(history, "go");
    history.location.state.__TSR_index = Number.NaN;
    onboarding.exit({ history, dest: "/wallet", step: "link" });
    expect(go).not.toHaveBeenCalled();
    expect(history.location.href).toBe("/wallet");
  });

  it("does not overwrite an unexpected traversal with a delayed destination", () => {
    const history = signupHistory();
    const traverse = history.go;
    vi.spyOn(history, "go").mockImplementation(() => {});
    onboarding.exit({ history, dest: "/wallet", step: "link" });
    traverse(-1);
    vi.advanceTimersByTime(10000);
    expect(history.location.href).toBe("/onboarding?step=profile");
    expect(onboarding.isExitInProgress()).toBe(false);
  });

  it.each(["delivered", "missed"])(
    "keeps the user's new destination when the history notification is %s",
    (notification) => {
      const history = signupHistory();
      vi.spyOn(history, "go").mockImplementation(() => {});
      onboarding.exit({ history, dest: "/wallet", step: "link" });
      if (notification === "missed") history.subscribers.clear();
      history.push("/settings/profile");
      vi.advanceTimersByTime(10000);
      expect(history.location.href).toBe("/settings/profile");
      expect(onboarding.isExitInProgress()).toBe(false);
    },
  );

  it("cancels the listener and timeout when a visit ends", () => {
    const history = signupHistory();
    const traverse = history.go;
    vi.spyOn(history, "go").mockImplementation(() => {});
    onboarding.exit({ history, dest: "/wallet", step: "link" });
    onboarding.reset();
    expect(vi.getTimerCount()).toBe(0);
    traverse(-3);
    expect(history.location.href).toBe("/");
  });

  it("truncates Forward through a real Router after deep-link exit", async () => {
    onboarding.reset();
    const rootRoute = createRootRoute({ component: Outlet });
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/",
      component: () => <div data-testid="home">home</div>,
    });
    const onboardingRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/onboarding",
      validateSearch: (s: Record<string, unknown>) => ({
        step: typeof s.step === "string" ? s.step : "welcome",
      }),
      component: () => <div data-testid="onboarding">onboarding</div>,
    });

    const history = createMemoryHistory({
      initialEntries: ["/onboarding?step=welcome"],
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, onboardingRoute]),
      history,
    });
    await router.load();
    render(<RouterProvider router={router} />);

    onboarding.noteRoot(router.history);
    await act(async () => {
      await router.navigate({ to: "/onboarding", search: { step: "profile" } });
    });
    await act(async () => {
      await router.navigate({ to: "/onboarding", search: { step: "card" } });
    });

    await act(async () => {
      onboarding.exit({ history: router.history, dest: "/", step: "card" });
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });

    await act(async () => {
      router.history.forward();
    });

    await waitFor(() => {
      expect(router.state.location.href).not.toContain("step=profile");
      expect(router.state.location.href).not.toContain("step=card");
    });
  });
});
