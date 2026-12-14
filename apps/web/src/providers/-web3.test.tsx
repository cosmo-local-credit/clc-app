import { QueryClient } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { Web3Provider } from "./web3";

const { reconnect, attempted, clear } = vi.hoisted(() => ({
  reconnect: vi.fn(),
  attempted: vi.fn(),
  clear: vi.fn(),
}));
vi.mock("wagmi", () => ({
  useReconnect: () => ({ mutate: reconnect }),
  WagmiProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("#/features/auth/api/identity-reset", () => ({ clearIdentitySecrets: clear }));
vi.mock("#/providers/auth-bootstrap", () => ({ markReconnectAttempted: attempted }));
vi.mock("#/providers/web3-config", () => ({ wagmiConfig: {} }));

afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
it.each(["legacy", "expired", "live"])(
  "checks a %s session before attempting to reconnect on reload",
  (state) => {
    if (state !== "legacy")
      localStorage.setItem(
        "clc.session.web",
        JSON.stringify({ id: "web", expires: Date.now() + (state === "expired" ? -1000 : 60000) }),
      );
    render(<Web3Provider queryClient={new QueryClient()}>Wallet</Web3Provider>);
    if (state === "live") {
      expect(reconnect).toHaveBeenCalledWith(undefined, { onSettled: attempted });
      expect(clear).not.toHaveBeenCalled();
    } else {
      expect(reconnect).not.toHaveBeenCalled();
      expect(clear).toHaveBeenCalledWith("none");
      expect(attempted).toHaveBeenCalledOnce();
    }
  },
);
