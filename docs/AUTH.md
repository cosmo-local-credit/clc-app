# Authentication Flow

Client-side authentication and wallet connection flows.

## Current Auth Model

The public market is the default route. Wallet connection alone is not enough to unlock private app actions.

A user is authenticated only when both are true:

1. wagmi has a connected wallet; and
2. `GET /auth/session` returns a session whose `address` matches the connected wallet.

`GET /auth/session` is the frontend source of truth for backend auth state:

- `204` means no valid backend session.
- `200 { address, chainId, role, sessionId, expiresAt }` means a valid cookie session exists.
- network/5xx errors are treated as `sessionCheckError`, not as guest state.

The app still supports two wallet connectors:

- `private-key`, backed by a stored paper-wallet key.
- `calibur-webauthn`, backed by a stored WebAuthn credential.

Web and Admin have separate cookies and inactivity deadlines. Core grants
two hours at sign-in. Foreground keyboard, pointer, touch and wheel input can
renew the current cookie through POST /auth/session/activity at most once a
minute. Session reads, focus changes, polling and reconnects preserve the
deadline. A role refresh also preserves the original deadline.

Only the session ID and deadline are shared across tabs in local storage.
Each app enforces expiry independently, including on wake and reload.
Signing out or reaching the deadline clears local signing credentials and
private query data. Closed or suspended tabs apply cleanup when they resume.
A fresh sign-in creates a new session ID. Older long-lived cookies are rejected.

Email and phone are optional profile details and may be shared. Identify
recipients by username, wallet address, saved recipient or QR code. Account
creation and recipient searches never check who owns a contact detail.

There are two authentication mechanisms, and they create a backend session differently:

- **Private key / paper wallet** (`private-key`): anyone can load a raw key, so the
  client proves control with a **SIWE signature** (`/auth/signin`). The recovered EOA
  signs a nonce; the backend ecrecovers it and issues the session cookie.
- **Passkey** (`calibur-webauthn`): the WebAuthn assertion is itself the authentication
  (device-bound credential + user verification). No SIWE is involved — the client gets a
  challenge, the authenticator signs it, and the backend verifies the P-256 assertion at
  `POST /auth/webauthn/verify`, then issues the session cookie. The connector still cannot
  sign arbitrary SIWE messages, and it never needs to.

In both cases the result is the same `__clc_auth` cookie and the normal `authenticated`
state from `/auth/session`.

## Auth States

| State                | Meaning                                                                                            | UI behavior                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `loading`            | Reconnect has not been attempted, wagmi is connecting/reconnecting, or `/auth/session` is pending. | Render a minimal skeleton. Do not flash the guest banner.                      |
| `guest`              | Reconnect settled and no wallet is connected.                                                      | Show public market + onboarding banner. Hide private tabs/routes.              |
| `connectedNoSession` | Wallet is connected but `/auth/session` is missing or belongs to another address.                  | Clear an expired session. A newly connected wallet can still complete sign-in. |
| `authenticated`      | Wallet is connected and `/auth/session.address` matches.                                           | Show full app navigation and private routes.                                   |
| `sessionCheckError`  | Session check failed due to network/server error.                                                  | Show retry. Do not silently demote already-mounted private UI to guest.        |

## Storage

`apps/web` is a shared-device app: one phone serves several village users, each
signing in with their own paper wallet. Client state therefore falls into three
kinds, and which kind a store belongs to decides how it is keyed and when it is
cleared.

### Credentials — single slot, deleted at every identity boundary

Never tiered by owner. Tiering these would leave every past user's raw private
key on the device permanently.

| Data                        | Storage         | Key                       | Written by                                                         | Cleared by                                                                  |
| --------------------------- | --------------- | ------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Paper-wallet private key    | `localStorage`  | `clc_pk_raw`              | `storePrivateKey`                                                  | `clearIdentitySecrets`, `clearPrivateKey`, private-key connector disconnect |
| Paper-wallet connected flag | `localStorage`  | `clc_pk_connected`        | `storePrivateKey`                                                  | as above                                                                    |
| Paper-wallet address        | `localStorage`  | `clc_pk_address`          | `storePrivateKey`                                                  | as above                                                                    |
| WebAuthn credential         | `localStorage`  | `clc_webauthn`            | `storeWebAuthnCredential`                                          | `clearIdentitySecrets`, `clearWebAuthnCredential`, Calibur disconnect       |
| Backend session             | HttpOnly cookie | `__clc_auth`              | backend `/auth/signin` (SIWE) or `/auth/webauthn/verify` (passkey) | backend `/auth/logout`, expiry                                              |
| wagmi connection state      | `localStorage`  | `wagmi.store`             | wagmi                                                              | wagmi on full disconnect                                                    |
| Last connector id           | `localStorage`  | `wagmi.recentConnectorId` | wagmi                                                              | never (connector id only, no address)                                       |

`clearIdentitySecrets(retain)` in `features/auth/api/identity-reset.ts` is the
one entry point. It takes the slot the caller is about to own, so a sign-in can
remove the _other_ kind of credential without destroying the one it just wrote.
Each connector's `disconnect()` only ever cleaned up after itself, which is why a
paper-wallet sign-out used to leave a mid-session passkey behind for the next
person to sign in with.

### Owner-tiered app data — `clc.t.<owner>.<name>`

Keyed by owner, so isolation is structural: a store that forgets to scope itself
reads a key nobody wrote. `<owner>` is a lowercased address or `guest`. Every
owner's tier is retained so a returning user finds their data, bounded by
`lib/storage/owner-tier-registry.ts` (least-recently-used cap, plus eviction on a
quota failure).

| Data                | Name                           | Owner from        |
| ------------------- | ------------------------------ | ----------------- |
| Address book        | `address-book.v1`              | `useStorageOwner` |
| Market facet filter | `market.filter-preferences.v1` | `useStorageOwner` |
| Pools facet filter  | `pools.filter-preferences.v1`  | `useStorageOwner` |
| Posts facet filter  | `posts.filter-preferences.v1`  | `useStorageOwner` |

### Single slot with an `owner` field — only one person's row can exist

Stronger than tiering for these two, because only one copy is ever on the device.

| Data         | Key                    | Bound by                                    |
| ------------ | ---------------------- | ------------------------------------------- |
| Last GPS fix | `clc_last_location_v2` | `owner` field, 24h TTL, cleared on sign-out |
| Unsent post  | `clc_post_draft_v1`    | `owner` field, 7d TTL                       |

### Device-scoped, not per user

| Data                      | Storage                 | Key / name                 | Notes                                                                                                                                                                                                                                      |
| ------------------------- | ----------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Notifications             | IndexedDB               | `clc-notifications`        | `inbox`/`ackQueue`/`pendingClickEvents` are per user and cleared at an identity boundary; `device` and `config` survive because the backend keys its device record on `deviceId`. See `features/notifications/recovery/identity-reset.ts`. |
| Theme                     | `localStorage`          | `clc.theme`                | Not identity data                                                                                                                                                                                                                          |
| Locale                    | `localStorage` + cookie | `clc.locale`, `clc_locale` | Not identity data                                                                                                                                                                                                                          |
| Stale-chunk reload marker | `sessionStorage`        | `clc:stale-chunk-reload:*` | Chunk error messages; falls back to `window.name`. Never cleared                                                                                                                                                                           |
| Precached assets          | Cache API               | `serwist-precache-v2-*`    | Build output only. No API response is cached                                                                                                                                                                                               |

The old `sessionStorage` token store was removed; requests use the HttpOnly
cookie. The storage-server session token copy lives only in the in-memory Query
cache under `imageKeys.token` and is dropped with the rest of `["clc", …]`.

### Identity boundaries

Three, because a session that expires and a different person signing in are the
same hazard, and only one of them involves anyone pressing "Sign out":

| Boundary                  | Where                                                                                                                                                     |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Explicit sign-out         | `features/home/ui/home-page.tsx` — clears secrets and the cache _before_ its first `await`, since the logout and disconnect failures are both swallowed   |
| Session expiry (any 401)  | `apps/web/src/router.tsx` — one handler on both `QueryCache` and `MutationCache`. Does **not** clear credentials: the cookie lapsed, not the device owner |
| A different user signs in | The sign-in panel's two branches, the `?w=` switch, onboarding                                                                                            |

Wagmi's auto-reconnect changes the identity with no flow code running, so it is
covered by derivation rather than by an event:
`features/auth/hooks/use-storage-owner.ts` recomputes the owner, and
`use-identity-transition.ts` reacts to a _resolved_ change. That hook must never
touch a credential — it observes an identity already established, so clearing
there would delete the key of the wallet that just connected.

`useStorageOwner` returns `null` while the session is undecided (in flight, or
failed). Not `guest`: writing a signed-in user's data into the guest tier during a
blip splits it across two tiers, and `null` also makes `A → null → A` a non-event,
so a flaky session check fires no teardown.

## Overall UI Flow

```mermaid
flowchart TD
  App["App root"] --> Web3["WagmiProvider"]
  Web3 --> Bootstrap["ReconnectOnMount marks reconnectAttempted"]
  Bootstrap --> Auth["useAuthStatus checks wagmi + /auth/session"]
  Auth --> Loading{"loading?"}
  Loading -->|"yes"| Skeleton["Render bg-background skeleton"]
  Loading -->|"no"| Index["/ route"]

  Index --> Guest{"authenticated?"}
  Guest -->|"no"| MarketGuest["Public market + onboarding banner"]
  Guest -->|"yes"| MarketAuth["Market by default + full nav"]

  MarketGuest --> Strip["Onboarding banner (thin strip)"]
  Strip --> Onboarding["/onboarding?redirect=..."]
  Onboarding --> Panel["LandingPage: SignInPanel + create account"]
  Panel --> Session["backend session cookie"]
  Session --> MarketAuth

  MarketAuth --> PrivateTabs["Wallet / Activity / Pools / Settings"]
  PrivateTabs --> SignOut["Sign out"]
  SignOut --> Logout["POST /auth/logout"]
  Logout --> Disconnect["wagmi disconnect"]
  Disconnect --> MarketGuest
```

## Public Market

`/` is public and renders the market map. Guests can browse marketplaces, shops, and offerings. Private tabs are hidden for guests. If a guest requests `/?tab=wallet`, the UI falls back to market and replaces the URL with the public tab.

The guest banner is a thin announcement strip at the top of the market
(`onboarding-banner.tsx`). It is purely an entry point: tapping it navigates to
`/onboarding` (preserving a validated `redirect` when there is private intent). It
contains no inline auth. The `/onboarding` route renders the `LandingPage` auth entry,
which handles both sign-in (`SignInPanel`) and the start of sign-up; language/theme
controls live there via `OnboardingMenu`.

## Sign-In Panel

`SignInPanel` lives in `apps/web/src/components/auth/` so it can be shared by route guards and the onboarding entry without sibling feature UI imports.

It accepts callbacks instead of hard-coding navigation:

```tsx
<SignInPanel onAuthenticated={closeSheetOrRenderGuardedRoute} />
```

Behavior:

- Private key / paper wallet: call backend SIWE sign-in first, then store/connect the private-key connector.
- Encrypted paper wallet: decrypt, then use the same private-key path.
- `404` from `/auth/signin`: send the user to sign-up, preserving a validated internal `redirect`.
- `403`: show approval pending/rejected UI.
- Passkey (`calibur-webauthn`): collect a WebAuthn assertion and call
  `POST /auth/webauthn/verify` (no `signMessage`, no SIWE). On success, store the recovered
  credential, connect the Calibur connector, and finish authenticated. `404`/`403` reuse the
  sign-up / approval branches above.

## Private Route Guard

Wallet routes under `/wallet/**` are wrapped with `AuthenticatedRoute`.

The guard does not redirect for sign-in. It renders an auth-required screen at the same URL. Once the user signs in, `useAuthStatus` changes to `authenticated` and the originally requested route renders automatically.

For sign-up, the guard navigates to `/onboarding?redirect=<current internal path>`. The redirect is validated to accept only internal paths beginning with `/` and reject external/protocol-relative URLs.

## Onboarding Flow

Onboarding remains a two-step client flow:

1. `OnboardingProfileForm` validates profile input.
2. `OnboardingWalletStep` generates a paper wallet and signs up with the backend.

`/onboarding` behavior:

- loading auth state: skeleton;
- authenticated: replace to `redirect ?? '/'`;
- guest or connected-without-session: render the `LandingPage` auth entry, then the
  profile/wallet sign-up flow once the user chooses to create an account.

On successful onboarding, the flow navigates to the validated redirect if present; otherwise it returns to `/` market.

## Re-authentication

When the inactivity deadline passes, Web disconnects the wallet and clears the saved
signing key. The user must sign in again. For a newly connected EOA-capable wallet
without a matching session, `useBackendWalletSignin(address, chainId)` completes SIWE
and invalidates the auth session query on success.

For Calibur/passkey connectors, re-authentication does not use SIWE (the connector cannot
sign arbitrary messages). Instead the UI prompts for a fresh WebAuthn assertion and calls
`POST /auth/webauthn/verify`, which re-issues the session cookie.

## Paper-Wallet URL Import

`useScanUrlImport()` checks `?w=<key>` once on root mount and strips the parameter.

New behavior:

- guest + raw/encrypted `?w=`: show an explicit import/sign-in prompt; do not silently connect;
- authenticated + raw `?w=`: show the switch-wallet dialog;
- invalid `?w=`: strip and ignore.

The import flow signs in with the backend before connecting the private-key connector.

## Replacing a Sign-in Card

A sign-in card's key is the root key of an EOA delegated to Calibur, and Calibur
cannot revoke a root key. So replacing a compromised card (GH #412) moves the
account to a new address. Settings → Sign-in → **Replace sign-in card** opens
`/settings/sign-in-card`, behind `VITE_KEY_ROTATION_ENABLED`.

1. **Review.** `loadRotationAssets` lists what the old wallet owns alone, from
   chain reads: pools (with the fee address when it is the creator's), vouchers
   whose `owner()` is the card (retired ones included), balances by `balanceOf`,
   and native gas. Safe-owned assets never qualify. Expired vouchers, sealed fee
   addresses, contracts whose reads fail and anything a per-call simulation says
   would revert are listed as staying behind; none of them stops the rest.
2. **New card.** Generated in memory, protected and saved with the shared
   `components/paper-wallet` builder, then scanned back. Nothing moves to a key
   nobody kept.
3. **Switch.** `POST /auth/key-rotation` with two SIWE proofs over the statement
   `buildKeyRotationStatement(old, new)`. When the account has an active passkey,
   the old card's proof must be a passkey assertion over
   `keyRotationPasskeyChallenge(statement, nonce)`, which commits to both cards;
   a sign-in assertion is refused. The wallet-switch signal is taken before the
   request, so a sign-out while it is pending wins over its answer. clc-core moves the account in
   place (same user id), retires the old address (E20 on any sign-in or recipient
   lookup) and signs out every session for it. The client then moves the owner
   tier (`moveOwnerTier`), stores the new key and connects it, as the `?w=`
   switch does.
4. **Move.** `runRotationBatches` relays the planned batches as the old wallet,
   one at a time, ownership before transfers. A lost response is resent as the
   identical request under its `operationId`.
5. **Passkeys.** `relinkMovedPasskeys` reads the account's passkeys from clc-core
   and registers each `moved` one on the new wallet with the new root key, skips
   any already registered, and follows a registration still settling. It is safe
   to run again, and stops at a registration whose outcome is unknown rather
   than sign the next one over the same Calibur nonce. A registration that
   reverts leaves the passkey `moved`, so Settings keeps offering **Finish moving
   your passkey**. Until then a moved passkey's sign-in answers E21, and a further
   replacement carries it along.

Both keys live only in `useRotationSession` (memory, no `persist`). It survives
`AuthenticatedRoute` remounting during the switch, retains through
`clearIdentitySecrets("private-key")`, and is cleared by `"none"`, by leaving the
route and when the flow ends. After a reload, Settings offers **Move what's left
from an old card** (`?from=<old address>`): scan the old card, or use a passkey
that was registered on it. A SUPERADMIN can move an account whose holder cannot
sign with either from the admin console; that moves only the account.

Multisig memberships stay with the old card: the other signers must replace it.

## Global 401 Handling

App-level React Query error handling watches for `BackendApiError` with `status === 401` or `code === 'E06'`. When seen, it invalidates `['auth', 'session']`. `useAuthStatus` then moves the UI to `connectedNoSession` so the user can re-authenticate.

## Connector Behavior

### Private-Key Connector

Reads the stored key from `localStorage` and derives the account with `privateKeyToAccount`.

Supported provider methods include:

- `eth_accounts`
- `eth_requestAccounts`
- `eth_chainId`
- `personal_sign`
- `eth_signTypedData_v4`
- `eth_sendTransaction`

### Calibur WebAuthn Connector

Reads a stored WebAuthn credential from `localStorage`.

Supported provider methods include:

- `eth_accounts`
- `eth_requestAccounts`
- `eth_chainId`
- `eth_sendTransaction`

Unsupported signing methods:

- `personal_sign`
- `eth_sign`
- `eth_signTypedData_v4`

The connector cannot sign arbitrary SIWE messages, and it does not need to: passkey
authentication uses the WebAuthn assertion verified at `POST /auth/webauthn/verify`, which
issues the session cookie directly. SIWE remains the path for raw private-key / paper-wallet
connectors only.

## Backend Dependencies

Implemented in `clc-core` for this revamp:

- `POST /auth/webauthn/verify` — verifies a WebAuthn assertion against the stored credential
  and issues the `__clc_auth` session cookie for a registered + approved user (404 not
  registered, 403 pending/rejected, 401 assertion failed). This is the WebAuthn assertion
  session endpoint the frontend depends on. **Requires deploying `clc-core` to staging.**

Open backend decisions:

1. Product/backend must choose legacy split auth (`/auth/signin` + `/auth/signup`) versus unified `/auth/siwe/verify` with pending approvals.
2. Production cookie settings must match app/API domain topology.
3. `/auth/session` may later include profile-completion metadata to avoid an extra profile check.
