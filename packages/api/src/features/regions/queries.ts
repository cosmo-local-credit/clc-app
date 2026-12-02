import type { ListingReviewView } from "@clc/core/features/regions/logic";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { transientBackendReadQueryPolicy } from "../../client/errors";
import type { ListingPreviewTarget, RegionsClient } from "./client";

export const regionKeys = {
  admin: (viewer: string) => ["clc", "admin", "regions", viewer.toLowerCase()] as const,
  mine: (viewer: string) => ["clc", "my-regions", viewer.toLowerCase()] as const,
  countries: (viewer: string) => [...regionKeys.admin(viewer), "countries"] as const,
  country: (viewer: string, code: string) => [...regionKeys.countries(viewer), code] as const,
};

const privateRead = { ...transientBackendReadQueryPolicy, staleTime: 0, gcTime: 0 };

export function adminRegionsQueryOptions(client: RegionsClient, viewer: string) {
  return queryOptions({
    queryKey: regionKeys.admin(viewer),
    queryFn: ({ signal }) => client.list(signal),
    enabled: Boolean(viewer),
    ...privateRead,
  });
}

export function myRegionsQueryOptions(client: RegionsClient, viewer: string) {
  return queryOptions({
    queryKey: regionKeys.mine(viewer),
    queryFn: ({ signal }) => client.myRegions(signal),
    enabled: Boolean(viewer),
    ...privateRead,
    refetchOnWindowFocus: "always",
  });
}

export function regionCountriesQueryOptions(client: RegionsClient, viewer: string) {
  return queryOptions({
    queryKey: regionKeys.countries(viewer),
    queryFn: ({ signal }) => client.countries(signal),
    enabled: Boolean(viewer),
    ...privateRead,
    staleTime: 5 * 60_000,
  });
}

export function regionCountryQueryOptions(client: RegionsClient, viewer: string, code: string) {
  return queryOptions({
    queryKey: regionKeys.country(viewer, code),
    queryFn: ({ signal }) => client.country(code, signal),
    enabled: Boolean(viewer) && Boolean(code),
    ...privateRead,
    staleTime: 5 * 60_000,
  });
}

export const listingReviewKeys = {
  all: ["clc", "listing-reviews"] as const,
  viewer: (viewer: string) => [...listingReviewKeys.all, viewer.toLowerCase()] as const,
};

export function poolListingPreviewQueryOptions(
  client: RegionsClient,
  viewer: string,
  lat: number | null,
  lng: number | null,
  target?: ListingPreviewTarget,
) {
  return queryOptions({
    ...privateRead,
    queryKey: [...listingReviewKeys.viewer(viewer), "pool-preview", lat, lng, target],
    queryFn: ({ signal }) =>
      target
        ? client.previewPoolListing(lat, lng, signal, target)
        : client.previewPoolListing(lat, lng, signal),
    enabled: Boolean(viewer),
    staleTime: 30_000,
  });
}

export function listingReviewsQueryOptions(
  client: RegionsClient,
  viewer: string,
  view: ListingReviewView,
) {
  return infiniteQueryOptions({
    ...privateRead,
    queryKey: [...listingReviewKeys.viewer(viewer), view],
    queryFn: ({ pageParam, signal }) => client.listingReviews(view, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
    enabled: Boolean(viewer),
    refetchOnWindowFocus: "always",
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}

export function poolListingReviewQueryOptions(
  client: RegionsClient,
  viewer: string,
  address: string,
) {
  return queryOptions({
    ...privateRead,
    queryKey: [...listingReviewKeys.viewer(viewer), "pool-detail", address.toLowerCase()],
    queryFn: ({ signal }) => client.poolListingReview(address, signal),
    enabled: Boolean(viewer && address),
    refetchOnWindowFocus: "always",
    refetchInterval: 30_000,
  });
}
