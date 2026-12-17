import { describe, expect, it } from "vite-plus/test";

import {
  formatCompactUnitOfAccountDisplayValue,
  formatOfferingDisplayPrice,
  formatOfferingDisplayValue,
  formatVoucherSupplyValue,
  formatOfferingQuantity,
  formatUnitOfAccountDisplayValue,
  formatVoucherRate,
  formatVoucherUnitValue,
  sumDecimalAmounts,
} from "./logic";

describe("formatOfferingDisplayValue", () => {
  it("localizes exact decimal strings without losing large values", () => {
    expect(formatOfferingDisplayValue("10000.25", "en")).toBe("10,000.25");
    expect(formatOfferingDisplayValue("10000.25", "de")).toBe("10.000,25");
    expect(formatOfferingDisplayValue("90071992547409931234.5", "de")).toBe(
      "90.071.992.547.409.931.234,5",
    );
  });

  it("rejects malformed values", () => {
    expect(formatOfferingDisplayValue("1,000", "en")).toBeNull();
  });
});

describe("formatUnitOfAccountDisplayValue", () => {
  it("rounds informational values to two localized decimal places", () => {
    expect(formatUnitOfAccountDisplayValue("1.000001", "en")).toBe("1.00");
    expect(formatUnitOfAccountDisplayValue("0.506", "en")).toBe("0.51");
    expect(formatUnitOfAccountDisplayValue("2", "de")).toBe("2,00");
  });

  it("keeps a positive sub-cent value visible and renders true zero normally", () => {
    expect(formatUnitOfAccountDisplayValue("0.009999", "en")).toBe("<0.01");
    expect(formatUnitOfAccountDisplayValue("0.000001", "de")).toBe("<0,01");
    expect(formatUnitOfAccountDisplayValue("0", "en")).toBe("0.00");
  });

  it("rounds large exact values without converting them to Number", () => {
    expect(formatUnitOfAccountDisplayValue("90071992547409931234.555", "en")).toBe(
      "90,071,992,547,409,931,234.56",
    );
  });

  it("rejects malformed values", () => {
    expect(formatUnitOfAccountDisplayValue("1,000", "en")).toBeNull();
  });
});

describe("formatCompactUnitOfAccountDisplayValue", () => {
  it("rounds exactly to at most two localized decimal places", () => {
    expect(formatCompactUnitOfAccountDisplayValue("848", "en")).toBe("848");
    expect(formatCompactUnitOfAccountDisplayValue("848.5", "en")).toBe("848.5");
    expect(formatCompactUnitOfAccountDisplayValue("848.567", "en")).toBe("848.57");
    expect(formatCompactUnitOfAccountDisplayValue("848.50", "de")).toBe("848,5");
    expect(formatCompactUnitOfAccountDisplayValue("999.999", "en")).toBe("1,000");
  });

  it("keeps tiny positive and arbitrarily large values honest", () => {
    expect(formatCompactUnitOfAccountDisplayValue("0.000001", "en")).toBe("<0.01");
    expect(formatCompactUnitOfAccountDisplayValue("0", "en")).toBe("0");
    expect(formatCompactUnitOfAccountDisplayValue("90071992547409931234.555", "en")).toBe(
      "90,071,992,547,409,931,234.56",
    );
  });

  it("rejects non-canonical input", () => {
    expect(formatCompactUnitOfAccountDisplayValue("1,000", "en")).toBeNull();
  });
});

describe("formatVoucherRate", () => {
  it("pairs a whole value with its unit of account", () => {
    expect(formatVoucherRate("10", "KSH")).toEqual({ value: "10", unit: "KSH" });
  });

  // `NUMERIC` casts to text with its stored scale, so a rate of one arrives as
  // "1.000000". "1 MALII = 1.000000 KSH" is noise, not precision.
  it("drops the scale Postgres pads a NUMERIC with", () => {
    expect(formatVoucherRate("1.000000", "KSH")?.value).toBe("1");
    expect(formatVoucherRate("10.50", "KES")?.value).toBe("10.5");
    expect(formatVoucherRate("0.500", "USD")?.value).toBe("0.5");
  });

  // Half a rate is not a rate. "1 MALII = 10" and "1 MALII = KSH" are both
  // worse than saying nothing, so either side missing suppresses the line.
  it.each([
    ["no value", null, "KSH"],
    ["no unit", "10", null],
    ["neither", null, null],
    ["blank value", "   ", "KSH"],
    ["blank unit", "10", "  "],
  ])("returns null with %s", (_label, value, unit) => {
    expect(formatVoucherRate(value, unit)).toBeNull();
  });

  // A rate is a claim about what a voucher is worth. Anything that is not a
  // plain non-negative decimal is suppressed rather than rendered as-is: this
  // string lands in the page unescaped-by-intent, and a stated rate the issuer
  // did not set is worse than a missing one.
  it.each([
    ["text", "ten"],
    ["a partial number", "10abc"],
    ["scientific notation", "1e3"],
    ["negative", "-10"],
    ["Infinity", "Infinity"],
    ["NaN", "NaN"],
    ["a thousands separator", "1,000"],
    ["a stray sign", "+10"],
    ["a bare dot", "."],
    ["hex", "0x10"],
  ])("returns null for %s", (_label, value) => {
    expect(formatVoucherRate(value, "KSH")).toBeNull();
  });

  it("keeps a legitimate zero rate", () => {
    expect(formatVoucherRate("0", "KSH")).toEqual({ value: "0", unit: "KSH" });
  });

  // Never routed through Number: a value with more significant digits than a
  // double holds must reach the screen exactly as the issuer stored it.
  it("preserves precision a double would round", () => {
    expect(formatVoucherRate("9007199254740993.25", "KSH")?.value).toBe("9007199254740993.25");
  });

  // Unit of account is free text from the issuer — KSH, Ksh, usd, Hour all
  // occur in the catalog. Normalising it would misreport what they wrote.
  it("passes the unit through verbatim apart from surrounding space", () => {
    expect(formatVoucherRate("1", " Hours ")?.unit).toBe("Hours");
    expect(formatVoucherRate("1", "usd")?.unit).toBe("usd");
  });
});

describe("formatVoucherUnitValue", () => {
  it("converts whole and decimal voucher amounts exactly", () => {
    expect(formatVoucherUnitValue("10", "1", "KES")).toEqual({ value: "10", unit: "KES" });
    expect(formatVoucherUnitValue("12.5", "2.4", "KES")).toEqual({
      value: "30",
      unit: "KES",
    });
  });

  it("keeps zero amounts while rejecting unset or incomplete rates", () => {
    expect(formatVoucherUnitValue("0", "2", "KES")).toEqual({ value: "0", unit: "KES" });
    expect(formatVoucherUnitValue("10", "0", "KES")).toBeNull();
    expect(formatVoucherUnitValue("10", null, "KES")).toBeNull();
    expect(formatVoucherUnitValue("10", "1", null)).toBeNull();
  });

  it("rejects malformed voucher amounts", () => {
    expect(formatVoucherUnitValue("1,000", "2", "KES")).toBeNull();
    expect(formatVoucherUnitValue("1.", "2", "KES")).toBeNull();
    expect(formatVoucherUnitValue("-1", "2", "KES")).toBeNull();
  });

  it("does not lose values beyond JavaScript's safe integer range", () => {
    expect(formatVoucherUnitValue("9007199254740993.25", "1.2", "KES")).toEqual({
      value: "10808639105689191.9",
      unit: "KES",
    });
  });

  it("trims issuer-authored whitespace and stored decimal scale", () => {
    expect(formatVoucherUnitValue("10.00", "1.000000", " Hours ")).toEqual({
      value: "10",
      unit: "Hours",
    });
  });
});

describe("formatOfferingDisplayPrice", () => {
  it.each(["100–200", "From 500", "Free", "10.5000", "مجاني"])(
    "preserves %s in the current unit",
    (price) => {
      expect(formatOfferingDisplayPrice(price, " BTN ")).toEqual({ value: price, unit: "BTN" });
      expect(formatOfferingDisplayPrice(price, "USD")).toEqual({ value: price, unit: "USD" });
    },
  );
  it("needs both text and a unit of account", () => {
    expect(formatOfferingDisplayPrice(" ", "KES")).toBeNull();
    expect(formatOfferingDisplayPrice(null, "KES")).toBeNull();
    expect(formatOfferingDisplayPrice("150", null)).toBeNull();
  });
});

describe("formatVoucherSupplyValue", () => {
  it("keeps exact numeric supply valuation and the symbol fallback", () => {
    expect(formatVoucherSupplyValue("9007199254740993.25", "1.2", "KES", "MOK")).toEqual({
      value: "10808639105689191.9",
      unit: "KES",
    });
    expect(formatVoucherSupplyValue("600.00", null, "KES", "MOK")).toEqual({
      value: "600",
      unit: "MOK",
    });
    expect(formatVoucherSupplyValue("600", "1", null, "")).toBeNull();
  });
  it.each([null, "0", "Free", "0.0", ""])("rejects invalid supply %s", (supply) => {
    expect(formatVoucherSupplyValue(supply, "1", "KES", "MOK")).toBeNull();
  });
});

describe("formatOfferingQuantity", () => {
  it.each([null, "", "0", "0.000", "many", "-1"])("omits %s", (quantity) => {
    expect(formatOfferingQuantity(quantity, "kg")).toBeNull();
  });

  it("keeps a positive quantity with an optional issuer-authored unit", () => {
    expect(formatOfferingQuantity("5.00", " kg ")).toEqual({ value: "5", unit: "kg" });
    expect(formatOfferingQuantity("1000000000", null)).toEqual({
      value: "1000000000",
      unit: null,
    });
  });

  it("omits the synthetic quantity one stored for a new offering write", () => {
    expect(formatOfferingQuantity("1", "hour", true)).toBeNull();
    expect(formatOfferingQuantity("2", "hour", true)).toEqual({ value: "2", unit: "hour" });
  });
});

describe("sumDecimalAmounts", () => {
  it("adds decimal text exactly", () => {
    expect(sumDecimalAmounts(["0.1", "1.15", "9007199254740993.25"])).toBe("9007199254740994.5");
  });

  it("rejects malformed values", () => {
    expect(sumDecimalAmounts(["1", "not-a-number"])).toBeNull();
  });
});
