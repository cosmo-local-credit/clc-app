import type { ProfileVisibility } from "@clc/core/features/public-profiles/logic";
import type {
  AccountLifecycle,
  SessionCapabilities,
} from "@clc/core/features/account-retirement/logic";
import { isTerminalOtxFailure } from "@clc/core/lib/otx";

import { BackendApiError } from "../../client/errors";
import type { HttpClient } from "../../client/http-client";

export type SignupSiwePayload = {
  message: string;
  signature: string;
  name: string;
  email?: string;
};

export type SignupResult = {
  userId: number | null;
  status: string;
  role: string;
  alreadyRegistered?: boolean;
};

export type SigninSiwePayload = {
  message: string;
  signature: string;
};

export type SigninResult = {
  userId: number;
  role: string;
};

export type WebAuthnAssertionPayload = {
  credentialId: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
};

export type WebAuthnSigninResult = {
  userId: number;
  role: string;
  address: string;
  keyHash: string;
  publicKeyX: string;
  publicKeyY: string;
};

export type SessionResult = {
  sessionId?: string;
  expiresAt?: string;
  address: string;
  chainId: number;
  /**
   * The signed-in user's role, e.g. "USER", "ADMIN", or "SUPERADMIN".
   *
   * Optional because a backend older than the change that added it omits the
   * field entirely. A client that authorizes on role must treat `undefined` as
   * "cannot determine" rather than "not privileged" — silently denying a real
   * administrator is the worse failure.
   */
  role?: string;
  /**
   * The account's retirement state. Absent from a backend older than account
   * retirement, which a client reads as `ACTIVE`.
   */
  accountLifecycle?: AccountLifecycle;
  /** When a retiring account closes. Null for an active one. */
  closesAt?: string | null;
  /** What this session may do. Render these instead of inferring from a status. */
  capabilities?: SessionCapabilities;
};

/**
 * Where a passkey's registration stands in clc-core.
 *
 * Only `active` signs in: the registration transaction succeeded on chain.
 * `pending` has been relayed and is waiting on that transaction; `failed` means
 * it reverted or was dropped. `legacy` rows predate confirmation tracking and
 * are awaiting clc-core's one-time chain check, which leaves the ones it could
 * not confirm `unverified`. `moved` came with the account when it replaced its
 * sign-in card, and signs in again once the new wallet registers it.
 */
export type WebAuthnCredentialState =
  | "pending"
  | "active"
  | "failed"
  | "legacy"
  | "unverified"
  | "moved";

export type WebAuthnCredentialSummary = {
  credentialId: string;
  state: WebAuthnCredentialState;
  createdAt: string;
  /** Set only while `pending`, so a client that reloaded can resume following it. */
  trackingId: string | null;
  /** Decimal P-256 coordinates. Absent from a backend that predates key rotation. */
  publicKeyX?: string;
  publicKeyY?: string;
};

/** A SIWE message whose statement is `buildKeyRotationStatement(old, new)`. */
export type KeyRotationSiweProof = { message: string; signature: string };

/**
 * `POST /auth/key-rotation`. The old card proves control with its own SIWE
 * signature, or — required when the account has an active passkey — with a
 * passkey assertion over `keyRotationPasskeyChallenge(statement, nonce)`.
 */
export type KeyRotationPayload = {
  old: { siwe: KeyRotationSiweProof } | { webauthn: WebAuthnAssertionPayload; nonce: string };
  new: KeyRotationSiweProof;
};

export type MovedPasskey = { credentialId: string; publicKeyX: string; publicKeyY: string };

export type KeyRotationResult = {
  userId: number;
  role: string;
  /** The account's new address. */
  address: `0x${string}`;
  oldAddress: `0x${string}`;
  /** Passkeys that came along and wait for the new wallet to register them. */
  movedPasskeys: MovedPasskey[];
  /** The same rotation had already committed; nothing new was written. */
  replayed: boolean;
};

export type AddressRotation = {
  id: number;
  oldAddress: `0x${string}`;
  newAddress: `0x${string}`;
  initiatedBy: "user" | "admin";
  createdAt: string;
};

/** `GET /auth/webauthn/credentials` — scoped by clc-core to the session's wallet. */
export type SystemInfo = {
  systemSigner: string;
  build: string;
};

export type WebAuthnCredentialsResult = {
  address: string;
  credentials: WebAuthnCredentialSummary[];
};

export type ProfilePayload = {
  publicProfile?: ProfileVisibility;
  username?: string;
  name: string;
  email: string;
  phone: string;
  country: string;
  /** Omitted only by clients released before profile preferences existed. */
  preferredCurrency?: string;
  /** An empty string explicitly clears a previously saved value. */
  bio?: string;
  /** An empty string explicitly clears a previously saved value. */
  website?: string;
  locationName?: string | null;
  geoLat?: number | null;
  geoLng?: number | null;
  clearLocation?: boolean;
  /**
   * A URL replaces, `null` clears, omitting the key preserves.
   *
   * clc-core cannot distinguish an absent field from a JSON `null` — both decode
   * to a nil pointer, and nil means preserve, which is what protects an avatar
   * from a client that knows nothing about it. So `null` is sent as the backend's
   * clearing sentinel, `""`, rather than as JSON null, which would silently do
   * nothing. See submitProfile.
   */
  avatarUrl?: string | null;
};

export type ProfileVisibilityPayload = { visibilityOnly: true; publicProfile: ProfileVisibility };

export type ProfileResult = {
  publicProfile?: ProfileVisibility;
  username?: string | null;
  address: string;
  name: string;
  email: string;
  phone: string;
  country: string;
  /** Optional while an older backend is deployed. */
  preferredCurrency?: string | null;
  /** Optional while an older backend is deployed. */
  bio?: string | null;
  /** Optional while an older backend is deployed. */
  website?: string | null;
  locationName?: string | null;
  geoLat?: number | null;
  geoLng?: number | null;
  /** Absent from a backend that predates avatars, so optional rather than nullable. */
  avatarUrl?: string | null;
  createdAt: string;
};

/**
 * What `POST /auth/profile` answers with: the saved row, minus `createdAt`, which
 * the update projection does not carry.
 */
export type SavedProfile = Omit<ProfileResult, "createdAt">;

/**
 * A copy of the session token that JavaScript can send to storage-server.
 *
 * The copy has the session JWT’s original two-hour deadline. As a full session credential,
 * it must live only in the in-memory Query cache — never `localStorage`,
 * `sessionStorage`, Zustand, a URL, or a dehydrated SSR payload — and it must be
 * dropped at every identity boundary. clc-core accepts a user JWT in an
 * `Authorization` header as well as in the cookie, so a leaked copy is API access
 * until it expires.
 */
export type StorageTokenResult = {
  token: string;
  expiresAt: string;
};

export type OtxRecord = {
  id: number;
  trackingId: string;
  otxType: string;
  txHash: string;
  nonce: number;
  replaced: boolean;
  createdAt: string;
  status?: string;
};

export type OtxTrackResult = {
  otx: OtxRecord[];
};

export type OtxTrackingOutcome =
  | { kind: "pending" }
  | { kind: "success"; otx: OtxRecord }
  | { kind: "error"; error: string };

const TRACKING_TIMEOUT_MS = 120_000;
export const TRACKING_POLL_MS = 2_000;

export type TrackingPollOptions = {
  timeoutMs?: number;
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /**
   * Treat a not-found as "the row has not been written yet" instead of a
   * failure.
   *
   * True for the relayer's own tracker, which issues a tracking id the moment it
   * accepts a batch and writes the OTX row from an async worker shortly after.
   * False for clc-core's `/api/v2/otx/track`, where a 404 is a decision rather
   * than a race: it answers only for rows the caller owns, so polling through
   * one would hang until the timeout instead of reporting the refusal.
   */
  pendingWhileNotFound?: boolean;
};

/**
 * Whether an error means "no such tracking row", across both trackers.
 *
 * Two arms because the two clients raise different types for the same status —
 * clc-core's `http.request` throws a classified `BackendApiError`, the relayer
 * client its own `RelayerError` carrying a raw `status`.
 */
export function isTrackingNotFound(error: unknown): boolean {
  if (error instanceof BackendApiError) return error.kind === "not-found";
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status: unknown }).status === 404
  );
}

/**
 * Polls a tracker until the transaction settles, and returns the winning record.
 *
 * Takes the tracker as a function because the two that exist answer for
 * different things: clc-core's projection covers deployments the signed-in user
 * owns, while the relayer's covers every batch it submitted — including one
 * signed by the relayer on a user's behalf, which never appears in the former.
 */
export async function pollTrackingCompletion(
  track: () => Promise<OtxTrackResult>,
  options: TrackingPollOptions = {},
): Promise<OtxRecord> {
  const timeoutMs = options.timeoutMs ?? TRACKING_TIMEOUT_MS;
  const pollMs = options.pollMs ?? TRACKING_POLL_MS;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    let result: OtxTrackResult | undefined;
    try {
      result = await track();
    } catch (error) {
      if (!(options.pendingWhileNotFound && isTrackingNotFound(error))) throw error;
    }

    const outcome = getTrackingOutcome(result);
    if (outcome.kind === "success") return outcome.otx;
    if (outcome.kind === "error") throw new Error(outcome.error);

    await sleep(pollMs);
  }

  throw new Error("Transaction was accepted but not confirmed on-chain.");
}

export type AuthClient = {
  getSiweNonce(): Promise<string>;
  /**
   * `detached` registers an account without keeping its session: the response's
   * cookie is discarded, so an operator issuing wallets stays signed in as
   * themselves.
   */
  signupWithSiwe(
    payload: SignupSiwePayload,
    options?: { detached?: boolean },
  ): Promise<SignupResult>;
  signinWithSiwe(payload: SigninSiwePayload): Promise<SigninResult>;
  signinWithWebAuthn(payload: WebAuthnAssertionPayload): Promise<WebAuthnSigninResult>;
  logout(sessionId?: string): Promise<void>;
  recordActivity(sessionId: string, signal?: AbortSignal): Promise<SessionResult | null>;
  getSession(signal?: AbortSignal): Promise<SessionResult | null>;
  getWebAuthnCredentials(): Promise<WebAuthnCredentialsResult>;
  /**
   * Moves the account to a new sign-in card. Authenticated by the two proofs,
   * not the session, and sets the new card's session cookie.
   */
  rotateKey(payload: KeyRotationPayload): Promise<KeyRotationResult>;
  /** The sign-in cards this account replaced, newest first. */
  listKeyRotations(): Promise<AddressRotation[]>;
  /** `GET /api/v2/system` — the platform signer, for any signed-in caller. */
  getSystem(): Promise<SystemInfo>;
  submitProfile(payload: ProfilePayload | ProfileVisibilityPayload): Promise<SavedProfile>;
  getProfile(signal?: AbortSignal): Promise<ProfileResult>;
  getStorageToken(): Promise<StorageTokenResult>;
  trackOtx(trackingId: string): Promise<OtxTrackResult>;
  waitForTrackingCompletion(trackingId: string, options?: TrackingPollOptions): Promise<OtxRecord>;
};

export function createAuthClient(http: HttpClient): AuthClient {
  async function trackOtx(trackingId: string): Promise<OtxTrackResult> {
    return http.request<OtxTrackResult>(`/api/v2/otx/track/${trackingId}`, { method: "GET" });
  }

  return {
    trackOtx,

    async getSiweNonce(): Promise<string> {
      const data = await http.request<{ nonce: string }>("/auth/nonce", {
        method: "POST",
        body: JSON.stringify({}),
      });
      return data.nonce;
    },

    async signupWithSiwe(payload, options): Promise<SignupResult> {
      try {
        return await http.request<SignupResult>("/auth/signup", {
          method: "POST",
          body: JSON.stringify(payload),
          ...(options?.detached ? { credentials: "omit" as const } : {}),
        });
      } catch (err) {
        // 409 means the *address* is already registered only when the backend
        // says so explicitly (code E17 = email conflict, a different identity
        // entirely). Swallowing an email conflict here would make the caller
        // sign in as this never-persisted address, which clc-core then
        // registers under placeholders rather than the email the user typed.
        if (err instanceof BackendApiError && err.status === 409 && err.code !== "E17") {
          return { userId: null, status: "REGISTERED", role: "USER", alreadyRegistered: true };
        }
        throw err;
      }
    },

    async signinWithSiwe(payload: SigninSiwePayload): Promise<SigninResult> {
      return http.request<SigninResult>("/auth/signin", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    // Passkey sign-in. The WebAuthn assertion is itself the authentication, so no
    // SIWE signature is involved — the backend verifies the assertion against the
    // stored credential and issues the session cookie. Mirrors signinWithSiwe's
    // error contract: 404 (not registered), 403 (pending/rejected), 401 (assertion
    // failed).
    async signinWithWebAuthn(payload: WebAuthnAssertionPayload): Promise<WebAuthnSigninResult> {
      return http.request<WebAuthnSigninResult>("/auth/webauthn/verify", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async logout(sessionId?: string): Promise<void> {
      await http.request<Record<string, never>>("/auth/logout", {
        ...(sessionId ? { headers: { "X-CLC-Session": sessionId } } : {}),
        method: "POST",
        body: JSON.stringify({}),
      });
    },

    async recordActivity(sessionId: string, signal?: AbortSignal) {
      return http.request<SessionResult | null>("/auth/session/activity", {
        method: "POST",
        headers: { "X-CLC-Session": sessionId },
        signal,
        cache: "no-store",
      });
    },

    async getSession(signal?: AbortSignal): Promise<SessionResult | null> {
      return http.request<SessionResult | null>("/auth/session", { method: "GET", signal });
    },

    async getWebAuthnCredentials(): Promise<WebAuthnCredentialsResult> {
      return http.request<WebAuthnCredentialsResult>("/auth/webauthn/credentials", {
        method: "GET",
      });
    },

    async rotateKey(payload): Promise<KeyRotationResult> {
      return http.request<KeyRotationResult>("/auth/key-rotation", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async listKeyRotations(): Promise<AddressRotation[]> {
      const result = await http.request<{ rotations?: AddressRotation[] | null }>(
        "/api/v2/users/me/key-rotations",
        { method: "GET", cache: "no-store" },
      );
      return result.rotations ?? [];
    },

    async getSystem(): Promise<SystemInfo> {
      return http.request<SystemInfo>("/api/v2/system", { method: "GET" });
    },

    // Returns the saved row rather than discarding it, so a caller can seed the
    // profile query instead of refetching what it just wrote.
    async submitProfile(payload: ProfilePayload | ProfileVisibilityPayload): Promise<SavedProfile> {
      if ("visibilityOnly" in payload) {
        return http.request<SavedProfile>("/auth/profile", {
          method: "POST",
          body: JSON.stringify({ visibilityOnly: true, publicProfile: payload.publicProfile }),
        });
      }
      return http.request<SavedProfile>("/auth/profile", {
        method: "POST",
        body: JSON.stringify({
          ...(payload.publicProfile === undefined ? {} : { publicProfile: payload.publicProfile }),
          name: payload.name,
          ...(payload.username === undefined ? {} : { username: payload.username }),
          email: payload.email,
          phone: payload.phone,
          country: payload.country,
          ...(payload.preferredCurrency === undefined
            ? {}
            : { preferredCurrency: payload.preferredCurrency }),
          ...(payload.bio === undefined ? {} : { bio: payload.bio }),
          ...(payload.website === undefined ? {} : { website: payload.website }),
          locationName: payload.locationName,
          geoLat: payload.geoLat,
          geoLng: payload.geoLng,
          ...(payload.clearLocation ? { clearLocation: true } : {}),
          // Omitted stays omitted, so the field is only ever sent deliberately.
          // `null` becomes clearAvatar: clc-core decodes JSON null to the same nil
          // pointer as an absent key, and nil preserves the stored avatar.
          ...(payload.avatarUrl === undefined
            ? {}
            : payload.avatarUrl === null
              ? { clearAvatar: true }
              : { avatarUrl: payload.avatarUrl }),
        }),
      });
    },

    async getProfile(signal?: AbortSignal): Promise<ProfileResult> {
      return http.request<ProfileResult>("/auth/profile", { method: "GET", signal });
    },

    async getStorageToken(): Promise<StorageTokenResult> {
      return http.request<StorageTokenResult>("/auth/storage-token", {
        method: "POST",
        body: JSON.stringify({}),
      });
    },

    async waitForTrackingCompletion(
      trackingId: string,
      options: TrackingPollOptions = {},
    ): Promise<OtxRecord> {
      return pollTrackingCompletion(() => trackOtx(trackingId), options);
    },
  };
}

/** Pure: derives the caller-facing outcome from a tracking response. */
export function getTrackingOutcome(result: OtxTrackResult | undefined): OtxTrackingOutcome {
  const otx = result?.otx ?? [];
  const currentChain = otx.filter((entry) => !entry.replaced);
  const active = (currentChain.length > 0 ? currentChain : otx).at(-1);

  const success = [...otx].reverse().find((entry) => entry.status === "SUCCESS");
  if (success) {
    return { kind: "success", otx: success };
  }

  const status = active?.status ?? "";
  if (active && isTerminalOtxFailure(status)) {
    return { kind: "error", error: `Transaction failed on-chain (${status}).` };
  }

  return { kind: "pending" };
}
