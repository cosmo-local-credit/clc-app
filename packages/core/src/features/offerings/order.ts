import { formatOfferingDisplayPrice, type OfferingDisplayPrice } from "../market/logic";

export const OFFERING_ORDER_MAX_ITEMS = 3;
export const OFFERING_ORDER_NOTE_MAX_LENGTH = 500;

export type OfferingOrderLine = {
  offeringId: string;
  name: string;
  quantity: string;
  unitLabel: string | null;
  unitPrice: OfferingDisplayPrice | null;
};

export type OfferingOrderLabels = {
  order: string;
  message: string;
  priceOnRequest: string;
};

export type OfferingOrderNoteResult =
  | { ok: true; note: string }
  | { ok: false; reason: "invalid-line" | "too-many-items" | "too-long" };

export function buildOfferingOrderLine(input: {
  offeringId: string;
  name: string;
  quantity: string;
  unitLabel: string | null;
  pricePerUnit: string | null;
  voucherUoa: string | null;
}): OfferingOrderLine | null {
  const name = input.name.trim();
  if (!name || !/^[1-9]\d*$/.test(input.quantity)) return null;
  return {
    offeringId: input.offeringId,
    name,
    quantity: input.quantity,
    unitLabel: input.unitLabel?.trim() || null,
    unitPrice: formatOfferingDisplayPrice(input.pricePerUnit, input.voucherUoa),
  };
}

/** This optional message describes the order after a transfer has completed. */
export function buildOfferingOrderNote(input: {
  message: string;
  lines: readonly OfferingOrderLine[];
  labels: OfferingOrderLabels;
}): OfferingOrderNoteResult {
  if (input.lines.length > OFFERING_ORDER_MAX_ITEMS) {
    return { ok: false, reason: "too-many-items" };
  }
  const sections: string[] = [];
  if (input.lines.length) {
    const lines = [input.labels.order];
    for (const { name, quantity, unitLabel, unitPrice } of input.lines) {
      if (!name.trim() || !/^[1-9]\d*$/.test(quantity))
        return { ok: false, reason: "invalid-line" };
      const price = unitPrice
        ? `${unitPrice.value} ${unitPrice.unit}`
        : input.labels.priceOnRequest;
      const perUnit = unitLabel ? ` / ${unitLabel}` : "";
      lines.push(`- ${quantity} × ${name} — ${price}${perUnit}`);
    }
    sections.push(lines.join("\n"));
  }
  const message = input.message.trim();
  if (message) sections.push(`${input.labels.message}: ${message}`);
  const note = sections.join("\n\n");
  if (note.length > OFFERING_ORDER_NOTE_MAX_LENGTH) return { ok: false, reason: "too-long" };
  return { ok: true, note };
}
