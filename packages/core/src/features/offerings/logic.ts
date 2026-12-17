import { z } from "zod";
import { isHttpUrl } from "../../lib/contact";
import { CUSTOM_UNIT_MAX_LENGTH } from "../vocabulary/logic";

/**
 * The built-in offering units shipped with every deployment.
 *
 * Custom units are loaded from clc-core at runtime. This list remains the label
 * registry for built-ins so apps can translate them without treating arbitrary
 * user text as a message id.
 *
 * Lower-case because the lookup is: the label an operator or a member reads is a
 * separate concern, owned by whichever app is rendering it. `apps/admin` keeps an
 * English option list, `apps/web` builds a translated one. Neither belongs here —
 * this package is platform-agnostic and carries no locale policy.
 */
export const OFFERING_UNITS = [
  "kg",
  "g",
  "litre",
  "item",
  "hour",
  "day",
  "bag",
  "unit",
  "bundle",
  "piece",
  "dozen",
  "serving",
  "trip",
  "session",
  "metre",
] as const;

export type OfferingUnit = (typeof OFFERING_UNITS)[number];

export function isOfferingUnit(value: unknown): value is OfferingUnit {
  return typeof value === "string" && (OFFERING_UNITS as readonly string[]).includes(value);
}

const offeringPricePerUnitSchema = z
  .string()
  .refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value), {
    message: "Enter a single line of up to 64 characters",
  })
  .pipe(
    z
      .string()
      .trim()
      .min(1, { message: "Enter a price per unit" })
      .refine((value) => Array.from(value).length <= 64, {
        message: "Enter a single line of up to 64 characters",
      }),
  );

const offeringNameSchema = z
  .string()
  .trim()
  .min(1, { message: "Enter what you are offering" })
  .max(120, { message: "Name must be 120 characters or fewer" });

const offeringDescriptionSchema = z
  .string()
  .trim()
  .min(1, { message: "Describe what you are offering" })
  .max(2000, { message: "Description must be 2,000 characters or fewer" });

/**
 * The stored photo, or nothing.
 *
 * A URL, never a `File`. The bytes go to storage first and only the URL it
 * returns is persisted, so by the time a value reaches this schema the upload has
 * already happened. The scheme check mirrors the column's own constraint: a data
 * URI is not a durable reference and clc-core will refuse it.
 */
const offeringImageUrlSchema = z
  .string()
  .trim()
  .refine((value) => isHttpUrl(value), {
    message: "The photo must be an uploaded image URL",
  })
  .nullable();

const offeringUnitSchema = z
  .string()
  .trim()
  .min(1, { message: "Choose a unit" })
  .max(CUSTOM_UNIT_MAX_LENGTH, { message: "Unit must be 32 characters or fewer" });

/**
 * The editable fields of an offering.
 *
 * Absent on purpose: the voucher (immutable, and part of the URL), the seller
 * (server-selected from the locked voucher owner), and every legacy import column
 * — quantity, frequency, location, geo, provenance. A form built from this schema
 * cannot offer a field the server would ignore.
 */
export const offeringWriteSchema = z.object({
  name: offeringNameSchema,
  description: offeringDescriptionSchema,
  unit: offeringUnitSchema,
  pricePerUnit: offeringPricePerUnitSchema,
  imageUrl: offeringImageUrlSchema,
  tags: z.array(z.string()).max(12, "Choose at most 12 tags").optional(),
});

export type OfferingWrite = z.infer<typeof offeringWriteSchema>;

/** Blank form values. The issuer must choose a unit. */
export const emptyOfferingWrite: {
  name: string;
  description: string;
  unit: string;
  pricePerUnit: string;
  imageUrl: string | null;
} = {
  name: "",
  description: "",
  unit: "",
  pricePerUnit: "",
  imageUrl: null,
};
