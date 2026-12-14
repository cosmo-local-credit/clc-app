import { formatTokenAmountFixed } from "../wallet/logic";

/**
 * A voucher's exchange rate, ready for display: "1 {symbol} = {value} {unit}".
 *
 * Deliberately not a string. The web layer routes the whole sentence through
 * one Lingui message so translators can reorder every part of it, which
 * concatenating translated fragments would prevent.
 */
export type VoucherRate = {
  value: string;
  unit: string;
};

export type OfferingQuantity = {
  value: string;
  unit: string | null;
};

export type OfferingDisplayPrice = {
  value: string;
  unit: string;
};

export type VoucherUnitValue = {
  value: string;
  unit: string;
};

/**
 * A plain non-negative decimal, matching the column's `>= 0` check. No sign, no
 * exponent, no separators — `NUMERIC::TEXT` emits none of those, so anything
 * that does is corrupt rather than merely unusual.
 */
const DECIMAL = /^\d+(\.\d+)?$/;

/** Localizes one exact decimal display value without crossing through Number. */
export function formatOfferingDisplayValue(value: string, locale?: string): string | null {
  const trimmed = value.trim();
  if (!DECIMAL.test(trimmed)) return null;
  const [whole = "", fraction = ""] = trimmed.split(".");
  return formatTokenAmountFixed(`${whole}${fraction}`, fraction.length, fraction.length, locale);
}

/**
 * Formats an informational Unit-of-Account value to currency-like precision.
 *
 * The exact canonical value remains the source of truth for snapshots and
 * calculations. Only its presentation is rounded, using integer arithmetic so
 * large values never cross through `Number`. A positive value below one
 * hundredth remains visible instead of being presented as zero.
 */
export function formatUnitOfAccountDisplayValue(value: string, locale?: string): string | null {
  const trimmed = value.trim();
  if (!DECIMAL.test(trimmed)) return null;

  const [whole = "", fraction = ""] = trimmed.split(".");
  const unscaled = BigInt(`${whole}${fraction}`);
  const firstTwoFractionDigits = fraction.padEnd(2, "0").slice(0, 2);
  if (unscaled > 0n && BigInt(whole) === 0n && firstTwoFractionDigits === "00") {
    return `<${formatTokenAmountFixed("1", 2, 2, locale)}`;
  }

  let hundredths = BigInt(whole) * 100n + BigInt(firstTwoFractionDigits || "0");
  if (fraction.length > 2 && (fraction[2] ?? "0") >= "5") {
    hundredths += 1n;
  }

  return formatTokenAmountFixed(hundredths.toString(), 2, 2, locale);
}

/**
 * The same exact currency-like rounding as `formatUnitOfAccountDisplayValue`,
 * but without padding a compact balance summary with insignificant zeroes.
 * Historical receipts deliberately keep their fixed two-decimal presentation;
 * this variant belongs to short, live identity summaries only.
 */
export function formatCompactUnitOfAccountDisplayValue(
  value: string,
  locale?: string,
): string | null {
  const trimmed = value.trim();
  if (!DECIMAL.test(trimmed)) return null;

  const [whole = "", fraction = ""] = trimmed.split(".");
  const unscaled = BigInt(`${whole}${fraction}`);
  const firstTwoFractionDigits = fraction.padEnd(2, "0").slice(0, 2);
  if (unscaled > 0n && BigInt(whole) === 0n && firstTwoFractionDigits === "00") {
    return `<${formatTokenAmountFixed("1", 2, 2, locale)}`;
  }

  let hundredths = BigInt(whole) * 100n + BigInt(firstTwoFractionDigits || "0");
  if (fraction.length > 2 && (fraction[2] ?? "0") >= "5") {
    hundredths += 1n;
  }

  const fractionDigits = hundredths % 100n === 0n ? 0 : hundredths % 10n === 0n ? 1 : 2;
  return formatTokenAmountFixed(hundredths.toString(), 2, fractionDigits, locale);
}

export function formatVoucherRate(value: string | null, unit: string | null): VoucherRate | null {
  // The unit is free text (KSH, Ksh, usd, Hour all occur), so it is only
  // trimmed. Normalising it would misreport what the issuer wrote.
  const trimmedUnit = unit?.trim();
  const trimmedValue = value?.trim();
  if (!trimmedUnit || !trimmedValue || !DECIMAL.test(trimmedValue)) return null;

  return { value: trimScale(trimmedValue), unit: trimmedUnit };
}

/**
 * Restates a voucher amount in the issuer's saved unit of account.
 *
 * The result stays canonical decimal text so callers can persist an exact
 * informational snapshot and localize it only at the display boundary. A zero
 * amount is legitimate; a zero rate is not, because the voucher profile treats
 * it as unset rather than claiming the voucher has no value.
 */
export function formatVoucherUnitValue(
  amount: string,
  voucherValue: string | null,
  voucherUoa: string | null,
): VoucherUnitValue | null {
  const trimmedAmount = amount.trim();
  if (!DECIMAL.test(trimmedAmount)) return null;

  const rate = formatVoucherRate(voucherValue, voucherUoa);
  if (!rate || isZero(rate.value)) return null;

  return {
    value: multiplyDecimals(trimScale(trimmedAmount), rate.value),
    unit: rate.unit,
  };
}

/** Voucher supply remains numeric, independent of descriptive Offer prices. */
export function formatVoucherSupplyValue(
  supply: string | null,
  voucherValue: string | null,
  voucherUoa: string | null,
  voucherSymbol: string,
): VoucherUnitValue | null {
  const amount = supply?.trim();
  if (!amount || !DECIMAL.test(amount) || isZero(amount)) return null;
  const converted = formatVoucherUnitValue(amount, voucherValue, voucherUoa);
  if (converted) return converted;
  const symbol = voucherSymbol.trim();
  return symbol ? { value: trimScale(amount), unit: symbol } : null;
}

/** The seller's wording is already in the Voucher's current unit of account. */
export function formatOfferingDisplayPrice(
  price: string | null,
  voucherUoa: string | null,
): OfferingDisplayPrice | null {
  const value = price?.trim();
  const unit = voucherUoa?.trim();
  return value && unit ? { value, unit } : null;
}

/**
 * A positive available quantity. The unit is issuer-authored free text and is
 * therefore trimmed but never translated or normalised.
 */
export function formatOfferingQuantity(
  quantity: string | null,
  unit: string | null,
  suppressSyntheticOne = false,
): OfferingQuantity | null {
  const trimmedQuantity = quantity?.trim();
  if (!trimmedQuantity || !DECIMAL.test(trimmedQuantity) || isZero(trimmedQuantity)) return null;
  const value = trimScale(trimmedQuantity);
  if (suppressSyntheticOne && value === "1") return null;
  return {
    value,
    unit: unit?.trim() || null,
  };
}

/** Adds non-negative decimal strings exactly, preserving no unnecessary scale. */
export function sumDecimalAmounts(values: readonly string[]): string | null {
  if (values.length === 0) return "0";
  if (values.some((value) => !DECIMAL.test(value.trim()))) return null;

  const scale = Math.max(...values.map((value) => value.trim().split(".")[1]?.length ?? 0));
  const sum = values.reduce((total, value) => {
    const [whole = "", fraction = ""] = value.trim().split(".");
    return total + BigInt(`${whole}${fraction.padEnd(scale, "0")}`);
  }, 0n);

  if (scale === 0) return sum.toString();
  const digits = sum.toString().padStart(scale + 1, "0");
  const boundary = digits.length - scale;
  return trimScale(`${digits.slice(0, boundary)}.${digits.slice(boundary)}`);
}

function isZero(value: string): boolean {
  return /^0+(\.0+)?$/.test(value);
}

/** Multiplies two valid decimal strings exactly and returns an unpadded decimal. */
function multiplyDecimals(left: string, right: string): string {
  const [leftWhole = "", leftFraction = ""] = left.split(".");
  const [rightWhole = "", rightFraction = ""] = right.split(".");
  const scale = leftFraction.length + rightFraction.length;
  const product = BigInt(leftWhole + leftFraction) * BigInt(rightWhole + rightFraction);
  if (scale === 0) return product.toString();

  const digits = product.toString().padStart(scale + 1, "0");
  const boundary = digits.length - scale;
  return trimScale(`${digits.slice(0, boundary)}.${digits.slice(boundary)}`);
}

/**
 * Drops the scale `NUMERIC::TEXT` pads with, without going through Number:
 * a voucher value may have more digits than a double can hold exactly, and
 * reformatting it would silently change the issuer's stated rate.
 */
function trimScale(value: string): string {
  if (!value.includes(".")) return value;
  return value.replace(/\.?0+$/, "");
}
