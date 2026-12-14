import { beforeEach, describe, expect, it } from "vite-plus/test";
import {
  clearPrivateKey,
  getStoredAddress,
  getStoredKey,
  privateKeyConnector,
  hasStoredPrivateKey,
  storePrivateKey,
} from "./privateKey";

const TEST_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const EXPECTED_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

beforeEach(() => {
  localStorage.clear();
});

describe("storePrivateKey", () => {
  it("stores the key and derives the correct address", () => {
    storePrivateKey(TEST_KEY);

    expect(getStoredKey()).toBe(TEST_KEY);
    expect(getStoredAddress()?.toLowerCase()).toBe(EXPECTED_ADDRESS.toLowerCase());
    expect(hasStoredPrivateKey()).toBe(true);
  });
});

describe("empty store", () => {
  it("getStoredKey returns null", () => {
    expect(getStoredKey()).toBeNull();
  });

  it("getStoredAddress returns null", () => {
    expect(getStoredAddress()).toBeNull();
  });

  it("hasStoredPrivateKey returns false", () => {
    expect(hasStoredPrivateKey()).toBe(false);
  });
});

describe("clearPrivateKey", () => {
  it("refuses the old signing key at the deadline, even before tab cleanup", async () => {
    storePrivateKey(TEST_KEY);
    const connector = privateKeyConnector()({ chains: [{ id: 100 }] } as never);
    const provider = (await connector.getProvider()) as {
      request: (request: { method: string }) => Promise<unknown>;
    };
    localStorage.setItem(
      "clc.session.web",
      JSON.stringify({ id: "prior", expires: Date.now() - 1 }),
    );
    expect(getStoredKey()).toBeNull();
    expect(await connector.isAuthorized()).toBe(false);
    await expect(connector.connect({ isReconnecting: true })).rejects.toThrow(
      "No private key stored",
    );
    await expect(provider.request({ method: "eth_accounts" })).rejects.toThrow(
      "Wallet disconnected",
    );
  });

  it("can connect a fresh card after logout while awaiting its new session", async () => {
    localStorage.setItem("clc.session.web", JSON.stringify({ id: "previous", expires: 0 }));
    storePrivateKey(TEST_KEY);
    const connector = privateKeyConnector()({ chains: [{ id: 100 }] } as never);
    const connected = await connector.connect();
    expect(connected.accounts).toEqual([getStoredAddress()]);
    expect(getStoredKey()).toBeNull();
    localStorage.setItem(
      "clc.session.web",
      JSON.stringify({ id: "fresh", expires: Date.now() + 7200000 }),
    );
    expect(getStoredKey()).toBe(TEST_KEY);
  });

  it("invalidates a provider obtained before the session ended", async () => {
    storePrivateKey(TEST_KEY);
    const connector = privateKeyConnector()({ chains: [{ id: 100 }] } as never);
    const provider = (await connector.getProvider()) as {
      request: (request: { method: string }) => Promise<unknown>;
    };
    expect(await provider.request({ method: "eth_accounts" })).toEqual([getStoredAddress()]);
    clearPrivateKey();
    await expect(provider.request({ method: "eth_accounts" })).rejects.toThrow(
      "Wallet disconnected",
    );
  });

  it("removes all stored data", () => {
    storePrivateKey(TEST_KEY);
    expect(hasStoredPrivateKey()).toBe(true);

    clearPrivateKey();

    expect(getStoredKey()).toBeNull();
    expect(getStoredAddress()).toBeNull();
    expect(hasStoredPrivateKey()).toBe(false);
  });
});
