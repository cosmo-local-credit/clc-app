import {
  type RegionInput,
  type ListingReviewView,
  listingPreviewSchema,
  listingReviewSchema,
  poolListingSnapshotSchema,
  regionCountryBoundarySchema,
  regionCountrySchema,
  regionSchema,
} from "@clc/core/features/regions/logic";
import { z } from "zod";
import { getAddress } from "viem";
import { BackendApiError, NO_HTTP_STATUS } from "../../client/errors";
import type { HttpClient } from "../../client/http-client";

const adminPath = "/api/v2/admin/regions";
const regionsResult = z.object({ regions: z.array(regionSchema) });
const regionResult = z.object({ region: regionSchema });
const countriesResult = z.object({ countries: z.array(regionCountrySchema) });
const listingPage = z.object({
  reviews: z.array(listingReviewSchema),
  next: z.string().nullable(),
});
const listingDetail = z.object({
  pool: poolListingSnapshotSchema.partial().extend({ active: z.boolean().optional() }),
  proposed: poolListingSnapshotSchema.nullable().optional(),
  canDiscard: z.boolean().optional(),
  review: listingReviewSchema,
  canDecide: z.boolean(),
  canResubmit: z.boolean(),
  selfReview: z.boolean(),
  preview: listingPreviewSchema.nullable(),
});
const listingActionResult = z.object({ address: z.string() });

const countryResult = z.object({ country: regionCountryBoundarySchema });

export type ListingPreviewTarget = { poolAddress: string } | { owner: string };

export type RegionsClient = ReturnType<typeof createRegionsClient>;

export function createRegionsClient(http: HttpClient) {
  async function request<S extends z.ZodType>(
    schema: S,
    path: string,
    options: RequestInit,
  ): Promise<z.infer<S>> {
    const response = schema.safeParse(
      await http.request<unknown>(path, {
        ...options,
        credentials: "include",
        cache: "no-store",
      }),
    );
    if (!response.success) {
      throw new BackendApiError(NO_HTTP_STATUS, "Invalid region response", undefined, {
        kind: "protocol",
      });
    }
    return response.data;
  }

  const regionPath = (id: string) => `${adminPath}/${encodeURIComponent(id)}`;
  // Core resolves a preset's canonical boundary. Sending the preview would let
  // clients accidentally redefine the country or exceed the write body limit.
  const regionBody = (input: RegionInput & { revision?: number }) =>
    JSON.stringify(input.countryCode ? { ...input, boundary: undefined } : input);
  const reviewPath = (address: string) => `/api/v2/pools/${getAddress(address)}/listing-review`;
  return {
    async previewPoolListing(
      geoLat: number | null,
      geoLng: number | null,
      signal?: AbortSignal,
      target?: ListingPreviewTarget,
    ) {
      return (
        await request(
          z.object({ preview: listingPreviewSchema }),
          "/api/v2/regions/listing-preview",
          {
            method: "POST",
            body: JSON.stringify({ geoLat, geoLng, ...target }),
            signal,
          },
        )
      ).preview;
    },
    async listingReviews(view: ListingReviewView, before?: string, signal?: AbortSignal) {
      const params = new URLSearchParams({ view });
      if (before) params.set("before", before);
      return request(listingPage, `/api/v2/listing-reviews?${params}`, { method: "GET", signal });
    },
    async poolListingReview(address: string, signal?: AbortSignal) {
      return request(listingDetail, reviewPath(address), { method: "GET", signal });
    },
    async decidePoolListing(
      address: string,
      decision: {
        version: string;
        status: "approved" | "denied";
        reason?: string;
        confirmSelfReview?: boolean;
      },
    ) {
      return request(listingActionResult, `${reviewPath(address)}/decision`, {
        method: "POST",
        body: JSON.stringify(decision),
      });
    },
    async resubmitPoolListing(address: string, version: string, policyVersion: string) {
      return request(listingActionResult, `${reviewPath(address)}/resubmit`, {
        method: "POST",
        body: JSON.stringify({ version, policyVersion }),
      });
    },
    async discardPoolListingEdit(address: string, version: string) {
      return request(listingActionResult, `${reviewPath(address)}/discard`, {
        method: "POST",
        body: JSON.stringify({ version }),
      });
    },
    async grantTrust(id: string, kind: "account" | "safe", address: string) {
      return (
        await request(regionResult, `${regionPath(id)}/trusted-accounts`, {
          method: "POST",
          body: JSON.stringify({ kind, address: getAddress(address.toLowerCase()) }),
        })
      ).region;
    },
    async revokeTrust(id: string, grant: string) {
      return (
        await request(
          regionResult,
          `${regionPath(id)}/trusted-accounts/${encodeURIComponent(grant)}`,
          { method: "DELETE" },
        )
      ).region;
    },
    async list(signal?: AbortSignal) {
      return (await request(regionsResult, adminPath, { method: "GET", signal })).regions;
    },
    async myRegions(signal?: AbortSignal) {
      return (await request(regionsResult, "/api/v2/regions/me", { method: "GET", signal }))
        .regions;
    },
    async countries(signal?: AbortSignal) {
      return (await request(countriesResult, `${adminPath}/countries`, { method: "GET", signal }))
        .countries;
    },
    async country(code: string, signal?: AbortSignal) {
      return (
        await request(countryResult, `${adminPath}/countries/${encodeURIComponent(code)}`, {
          method: "GET",
          signal,
        })
      ).country;
    },
    async create(input: RegionInput, signal?: AbortSignal) {
      return (
        await request(regionResult, adminPath, {
          method: "POST",
          body: regionBody(input),
          signal,
        })
      ).region;
    },
    async update(id: string, input: RegionInput & { revision: number }, signal?: AbortSignal) {
      return (
        await request(regionResult, regionPath(id), {
          method: "PUT",
          body: regionBody(input),
          signal,
        })
      ).region;
    },
    async setAssignment(
      id: string,
      address: string,
      assigned: boolean,
      confirmGlobalConversion = false,
      signal?: AbortSignal,
    ) {
      return (
        await request(
          regionResult,
          `${regionPath(id)}/assignments/${encodeURIComponent(getAddress(address))}`,
          { method: "PUT", body: JSON.stringify({ assigned, confirmGlobalConversion }), signal },
        )
      ).region;
    },
  };
}
