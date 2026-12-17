import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createHttpClient } from "../../client/http-client";
import { createIdentityClient } from "./client";

const api = createIdentityClient(createHttpClient({ baseUrl: "https://api.test" }));

function response(result: unknown) {
  return {
    ok: true,
    status: 200,
    statusText: "",
    text: () => Promise.resolve(JSON.stringify({ ok: true, description: "test", result })),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("identity client", () => {
  it("checks only the username, even with legacy inputs and responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response({
        email: { available: false },
        phone: { available: false },
        username: { available: true },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const legacy = { username: " Alice ", email: "a@example.test", phone: "+254712345678" };
    await expect(api.getAvailability(legacy)).resolves.toEqual({ username: { available: true } });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/api/v2/identity/availability?username=Alice",
      expect.objectContaining({ credentials: "include", cache: "no-store" }),
    );
  });
  it("requires a username", async () => {
    await expect(api.getAvailability({ username: " " })).rejects.toThrow("A username");
  });
  it("keeps unspecified results distinct from taken usernames", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(response({}))
        .mockResolvedValueOnce(response({ username: { available: false } })),
    );
    await expect(api.getAvailability({ username: "alice" })).resolves.toEqual({
      username: undefined,
    });
    await expect(api.getAvailability({ username: "alice" })).resolves.toEqual({
      username: { available: false },
    });
  });
});
