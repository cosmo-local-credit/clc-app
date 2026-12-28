import { poolQueryOptions } from "@clc/api/features/pools/queries";
import { DEFAULT_POOL_TERMS_URL } from "@clc/core/features/pools/terms";
import { useQueries } from "@tanstack/react-query";

import { poolsClient } from "#/lib/api/pools";

// Follow the actual recipients of the quote. A route can contain pools with
// different terms, or revisit a pool. Never infer the policy from its name.
export function usePoolTermsReview(addresses: readonly string[]) {
  const unique = [...new Set(addresses.map((address) => address.toLowerCase()))];
  const results = useQueries({
    queries: unique.map((address) => ({
      ...poolQueryOptions(poolsClient, address),
      retry: false,
      staleTime: 0,
    })),
  });
  return {
    // A cached agreement can still look successful while its replacement loads.
    ready: results.every((result) => result.isSuccess && result.fetchStatus === "idle"),
    failed: results.some((result) => result.isError),
    retry: () => {
      for (const result of results) {
        if (result.isError) void result.refetch();
      }
    },
    defaults: results.flatMap(({ data }) => (data?.terms === DEFAULT_POOL_TERMS_URL ? [data] : [])),
  };
}

export type PoolTermsReview = ReturnType<typeof usePoolTermsReview>;
