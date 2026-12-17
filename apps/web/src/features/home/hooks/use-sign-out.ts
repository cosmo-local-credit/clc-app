import { endSession } from "@clc/api/features/auth/session-clock";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useDisconnect } from "wagmi";

import { clearMarketDiscoveryArea } from "#/components/nearby-catalog";
import { clearIdentitySecrets, clearScopedQueries } from "#/features/auth/api/identity-reset";
import { useBackendLogout } from "#/features/auth/hooks/use-auth-session";
import { authSessionQueryKey } from "#/features/auth/hooks/use-auth-status";
import { clearPersistedLocation } from "#/features/home/api/last-location-storage";
import { GUEST_STORAGE_OWNER } from "#/lib/storage/owner-tier-key";
import { abortWalletSwitch } from "#/lib/wallet-session";

/**
 * The same sequence the phone settings row runs. Everything that must happen
 * even when a later await throws runs before the first await.
 */
export function useSignOut(locationOwner: string) {
  const navigate = useNavigate();
  const { mutateAsync: disconnect } = useDisconnect();
  const queryClient = useQueryClient();
  const backendLogout = useBackendLogout();
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function signOut() {
    const id = endSession("web");
    abortWalletSwitch();
    clearIdentitySecrets("none");
    clearPersistedLocation();
    if (locationOwner !== GUEST_STORAGE_OWNER) clearMarketDiscoveryArea(locationOwner);
    clearScopedQueries(queryClient);
    // Match session expiry. A late refresh must never revive the signed-out wallet.
    void queryClient.cancelQueries({ queryKey: authSessionQueryKey });
    queryClient.setQueriesData({ queryKey: authSessionQueryKey, type: "active" }, null);
    setIsSigningOut(true);
    // Replace the outgoing account's destination now. A late logout must
    // never take the next account away from its own page.
    await Promise.allSettled([
      navigate({ to: "/", search: { tab: "market", view: "map" }, replace: true }),
      backendLogout.mutateAsync(id),
      disconnect(),
    ]);
    setIsSigningOut(false);
  }

  return { signOut, isSigningOut };
}
