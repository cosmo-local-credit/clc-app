import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { adminSessionQueryKey } from "./admin-session";
import { useOperatorKeyStore } from "./operator-key";
import { useAdminPasskeySignin, useAdminPrivateKeySignin } from "./use-admin-signin";

vi.mock("#/lib/api", () => ({
  clcApi: { auth: { signinWithWebAuthn: async () => ({ address: "0x123" }) } },
}));
vi.mock("#/lib/chain", () => ({ CHAIN_ID: 100 }));
vi.mock("@clc/api/features/auth/siwe", () => ({
  privateKeySigner: vi.fn(),
  signInWithSiwe: async () => ({}),
}));
vi.mock("./webauthn-assertion", () => ({
  collectAdminAssertion: async () => ({ credentialId: "test-credential" }),
}));

afterEach(() => {
  useOperatorKeyStore.getState().clear();
  vi.restoreAllMocks();
});

it.each(["privateKey", "passkey"])(
  "refreshes the Admin session in place after %s sign-in",
  async (method) => {
    const client = new QueryClient();
    const getSession = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ role: "ADMIN" });
    await client.fetchQuery({ queryKey: adminSessionQueryKey, queryFn: getSession });
    client.setQueryData(["clc", "accounts"], ["previous operator"]);
    const start = window.location.href;
    const go = vi.spyOn(window.history, "go");
    const back = vi.spyOn(window.history, "back");
    const { result } = renderHook(
      () => ({ key: useAdminPrivateKeySignin(), passkey: useAdminPasskeySignin() }),
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    await act(async () => {
      if (method === "privateKey") await result.current.key.mutateAsync(`0x${"1".repeat(64)}`);
      else await result.current.passkey.mutateAsync();
    });
    expect(useOperatorKeyStore.getState().key?.kind).toBe(method);
    expect(client.getQueryData(adminSessionQueryKey)).toEqual({ role: "ADMIN" });
    expect(client.getQueryData(["clc", "accounts"])).toBeUndefined();
    expect(go).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
    expect(window.location.href).toBe(start);
  },
);
