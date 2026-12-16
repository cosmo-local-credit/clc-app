import { sessionEnded } from "@clc/api/features/auth/session-clock";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";

import { BackendApiError, transientBackendReadQueryPolicy } from "@clc/api/client/errors";
import { type SessionResult } from "@clc/api/features/auth/client";
import { useReconnectAttempted } from "#/providers/auth-bootstrap";
import { authClient } from "#/lib/api/auth";

type AuthStatusState =
  | "loading"
  | "guest"
  | "connectedNoSession"
  | "authenticated"
  | "sessionCheckError";

export type AuthStatus = {
  state: AuthStatusState;
  isLoading: boolean;
  isAuthenticated: boolean;
  needsBackendSignin: boolean;
  address: `0x${string}` | undefined;
  chainId: number | undefined;
  connectorId: string | undefined;
  session: SessionResult | null | undefined;
  error: Error | null;
  retry: () => void;
  /** The session check is running again after `retry`. */
  retrying: boolean;
};

export const authSessionQueryKey = ["auth", "session"] as const;

export function authSessionCacheOptions(address: string | undefined) {
  return {
    queryKey: [...authSessionQueryKey, address?.toLowerCase() ?? "none"] as const,
    // AppInner observes the session across navigation. Drop it on disconnect
    // so a returning wallet waits for a fresh check, including after signup.
    gcTime: 0,
  };
}

export function useAuthStatus(): AuthStatus {
  const reconnectAttempted = useReconnectAttempted();
  const { address, chainId, connector, status } = useConnection();
  const sessionQuery = useQuery({
    ...authSessionCacheOptions(address),
    queryFn: async ({ signal }) => {
      const result = await authClient.getSession(signal);
      return result && sessionEnded("web", result) ? null : result;
    },
    enabled: reconnectAttempted && !!address,
    ...transientBackendReadQueryPolicy,
  });

  const connectorId = connector?.id;
  const session = sessionQuery.data;
  const failure = sessionQuery.error ?? sessionQuery.failureReason;
  const error = failure instanceof Error ? failure : null;

  let state: AuthStatusState;
  if (!reconnectAttempted || status === "connecting" || status === "reconnecting") {
    state = "loading";
  } else if (!address) {
    state = "guest";
  } else if (sessionQuery.isError || failure != null) {
    if (error instanceof BackendApiError && error.kind === "unauthenticated") {
      state = "connectedNoSession";
    } else {
      state = "sessionCheckError";
    }
  } else if (sessionQuery.isPending) {
    state = "loading";
  } else if (!session) {
    state = "connectedNoSession";
  } else if (session.address.toLowerCase() !== address.toLowerCase()) {
    state = "connectedNoSession";
  } else {
    state = "authenticated";
  }

  return {
    state,
    isLoading: state === "loading",
    isAuthenticated: state === "authenticated",
    needsBackendSignin: state === "connectedNoSession",
    address,
    chainId,
    connectorId,
    session,
    error,
    retry: () => {
      void sessionQuery.refetch();
    },
    retrying: sessionQuery.isFetching,
  };
}
