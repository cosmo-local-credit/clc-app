import { useEffect, useRef } from "react";
import type { AuthClient, SessionResult } from "./client";

// Only non-secret metadata is shared between tabs. The HttpOnly cookie and
// its server-issued expiry are authoritative. Each app has its own cookie.
export type SessionApp = "web" | "admin";
type Deadline = { id: string; expires: number };
const storageKey = (app: SessionApp) => "clc.session." + app;
const renewalInterval = 60_000;
const interactions = ["pointerdown", "keydown", "wheel", "touchstart", "click"] as const;

function read(app: SessionApp): Deadline | null {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey(app)) ?? "null");
    if (typeof data?.id === "string" && Number.isFinite(data.expires)) return data;
  } catch {
    // Storage is optional. The running tab still enforces its own timer.
  }
  return null;
}

function write(app: SessionApp, value: Deadline) {
  try {
    localStorage.setItem(storageKey(app), JSON.stringify(value));
  } catch {
    // Storage may be disabled.
  }
}

export function isSessionExpired(app: SessionApp) {
  const stored = read(app);
  return Boolean(stored && stored.expires <= Date.now());
}

export function hasLiveSession(app: SessionApp) {
  return (read(app)?.expires ?? 0) > Date.now();
}

// Remember the ended ID so a delayed response or a failed offline logout
// cannot revive the same session. A fresh sign-in always has a different ID.
export function endSession(app: SessionApp) {
  const current = read(app);
  if (!current?.expires) return;
  write(app, { ...current, expires: 0 });
  return current.id;
}

export function sessionEnded(app: SessionApp, session: SessionResult) {
  const current = read(app);
  return current?.id === session.sessionId && current?.expires === 0;
}

type SessionActions = {
  expire: () => void;
  refresh: (session: SessionResult) => void;
  replace: () => void;
};

function watchSession(
  app: SessionApp,
  client: Pick<AuthClient, "recordActivity">,
  id: string,
  expires: number,
  actions: SessionActions,
  allowRenewal: boolean,
) {
  const saved = read(app);
  // Another tab may already have renewed the same session.
  if (saved?.id === id) expires = saved.expires === 0 ? 0 : Math.max(saved.expires, expires);
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout>;
  let nextRenewal = 0;
  let sending = false;

  function stop() {
    clearTimeout(timer);
    controller.abort();
  }

  function check() {
    if (signal.aborted) return false;
    const other = read(app);
    if (other && other.id !== id) {
      stop();
      actions.replace();
      return false;
    }
    if (other && (other.expires === 0 || other.expires > expires)) expires = other.expires;
    if (!Number.isFinite(expires) || expires <= Date.now()) {
      stop();
      endSession(app);
      actions.expire();
      return false;
    }
    clearTimeout(timer);
    timer = setTimeout(check, expires - Date.now());
    return true;
  }

  async function activity(event: Event) {
    if (!event.isTrusted || document.hidden || sending || !check() || Date.now() < nextRenewal)
      return;
    sending = true;
    nextRenewal = Date.now() + renewalInterval;
    try {
      const session = await client.recordActivity(id, signal);
      if (!check()) return;
      if (!session || session.sessionId !== id || !session.expiresAt) {
        stop();
        endSession(app);
        actions.expire();
        return;
      }
      const updated = Date.parse(session.expiresAt);
      if (updated > expires) {
        expires = updated;
        write(app, { id, expires });
        check();
      }
      actions.refresh(session);
    } catch {
      // Offline or server error. Keep the last confirmed deadline. A later
      // interaction may retry, polling and reconnects never renew a session.
      nextRenewal = Date.now() + 5_000;
    } finally {
      sending = false;
    }
  }

  if (
    Number.isFinite(expires) &&
    expires > Date.now() &&
    (saved?.id !== id || saved.expires !== expires)
  ) {
    write(app, { id, expires });
  }
  if (!check()) return stop;
  if (allowRenewal) {
    for (const type of interactions)
      window.addEventListener(type, activity, { passive: true, capture: true, signal });
  }
  window.addEventListener(
    "storage",
    (event) => {
      if (event.key === storageKey(app) || event.key === null) check();
    },
    { signal },
  );
  document.addEventListener("visibilitychange", check, { signal });
  window.addEventListener("pageshow", check, { signal });
  return stop;
}

export function useSessionClock(
  app: SessionApp,
  client: Pick<AuthClient, "recordActivity">,
  session: SessionResult | null | undefined,
  actions: SessionActions,
) {
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  const id = session?.sessionId;
  const pending = session === undefined;
  // The renewal response updates the session query. Keep the existing rate
  // limit and listeners when that happens, switching only on a new ID.
  const expiry = useRef(session?.expiresAt);
  useEffect(() => {
    expiry.current = session?.expiresAt;
  }, [session?.expiresAt]);
  useEffect(() => {
    const saved = read(app);
    const currentId = id ?? (pending && saved?.expires ? saved.id : undefined);
    const deadline = id ? Date.parse(expiry.current ?? "") : saved?.expires;
    if (!currentId || deadline === undefined) return;
    return watchSession(
      app,
      client,
      currentId,
      deadline,
      {
        expire: () => latest.current.expire(),
        replace: () => latest.current.replace(),
        refresh: (next) => latest.current.refresh(next),
      },
      Boolean(id),
    );
  }, [app, client, id, pending]);
}
