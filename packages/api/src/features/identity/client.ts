import type { HttpClient } from "../../client/http-client";

export type IdentityFieldAvailability = {
  available: boolean;
};

/** Only the fields that were asked about are present. */
export type IdentityAvailability = {
  username?: IdentityFieldAvailability;
};

export type IdentityAvailabilityQuery = {
  username?: string;
};

/** Check a username without reserving it. The signed-in account may keep its current name. */
export function createIdentityClient(http: HttpClient) {
  return {
    async getAvailability(
      query: IdentityAvailabilityQuery,
      init?: { signal?: AbortSignal },
    ): Promise<IdentityAvailability> {
      const search = new URLSearchParams();
      const username = query.username?.trim().normalize("NFC");
      if (username) search.set("username", username);
      if ([...search.keys()].length === 0) {
        throw new Error("A username to check is required.");
      }

      const result = await http.request<Record<string, unknown>>(
        `/api/v2/identity/availability?${search}`,
        { method: "GET", cache: "no-store", signal: init?.signal },
      );
      return {
        username: readField(result.username),
      };
    },
  };
}

function readField(value: unknown): IdentityFieldAvailability | undefined {
  if (value == null || typeof value !== "object") return undefined;
  return { available: (value as { available?: unknown }).available !== false };
}
