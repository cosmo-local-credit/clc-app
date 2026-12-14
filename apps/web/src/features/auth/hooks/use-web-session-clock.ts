import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { disconnect } from "wagmi/actions";
import { useSessionClock, endSession } from "@clc/api/features/auth/session-clock";
import type { SessionResult } from "@clc/api/features/auth/client";
import { clearIdentitySecrets, clearScopedQueries } from "#/features/auth/api/identity-reset";
import { authClient } from "#/lib/api/auth";
import { wagmiConfig } from "#/providers/web3-config";
import { abortWalletSwitch } from "#/lib/wallet-session";
import { clearPersistedLocation } from "#/features/home/api/last-location-storage";
import { clearMarketDiscoveryArea } from "#/components/nearby-catalog";
import { authSessionQueryKey, type AuthStatus } from "./use-auth-status";

export function useWebSessionClock(auth: AuthStatus) {
  const cache = useQueryClient();
  const { address, session, state } = auth;
  function expire() {
    abortWalletSwitch();
    clearIdentitySecrets("none");
    clearPersistedLocation();
    if (address) clearMarketDiscoveryArea(address.toLowerCase());
    void cache.cancelQueries({ queryKey: authSessionQueryKey });
    cache.setQueriesData({ queryKey: authSessionQueryKey }, null);
    clearScopedQueries(cache);
    void disconnect(wagmiConfig).catch(() => {});
  }
  // A connected wallet can differ from the old cookie while the user is
  // switching. Never extend that cookie through activity on the new wallet.
  const current =
    session && session.address.toLowerCase() !== address?.toLowerCase() ? null : session;
  useSessionClock("web", authClient, current, {
    expire,
    // A sign-in in another tab has replaced this wallet's credentials.
    replace: () => window.location.reload(),
    refresh: (next) => {
      cache.setQueriesData<SessionResult | null>({ queryKey: authSessionQueryKey }, (current) =>
        current?.sessionId === next.sessionId ? next : current,
      );
    },
  });
  useEffect(() => {
    // A server check can complete after the local deadline but before the
    // suspended tab's timer runs. Clear once even in that order.
    if (state === "connectedNoSession" && session === null && endSession("web")) {
      expire();
    }
  }, [state, session, address, cache]);
}
