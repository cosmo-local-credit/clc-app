import { isContactQuery } from "@clc/core/lib/contact";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  recipientReverseQueryOptions,
  recipientSearchQueryOptions,
} from "@clc/api/features/recipients/queries";

import { recipientsClient } from "#/lib/api/recipients";

export function useRecipientSearch(input: string | null, allowPools: boolean) {
  const query = input && isContactQuery(input) ? null : input;
  const [debounced, setDebounced] = useState(query);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const results = useQuery({
    ...recipientSearchQueryOptions(
      recipientsClient,
      debounced ?? "none",
      allowPools ? undefined : "user",
    ),
    enabled: Boolean(debounced) && debounced === query,
  });
  return {
    ...results,
    data: query && debounced === query ? results.data : undefined,
    error: query && debounced === query ? results.error : null,
    isDebouncing: debounced !== query,
  };
}

export function useReverseRecipientResolution(address: string | null) {
  return useQuery({
    ...recipientReverseQueryOptions(recipientsClient, address ?? "none"),
    enabled: Boolean(address),
  });
}
