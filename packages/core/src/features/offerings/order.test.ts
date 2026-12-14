import { describe, expect, it } from "vite-plus/test";
import { buildOfferingOrderLine, buildOfferingOrderNote, type OfferingOrderLine } from "./order";

const labels = { order: "Order", message: "Message", priceOnRequest: "Price on request" };
const lunch = {
  offeringId: "one",
  name: " Lunch ",
  quantity: "2",
  unitLabel: " serving ",
  pricePerUnit: "100–200",
  voucherUoa: "BTN",
};
const line = buildOfferingOrderLine(lunch)!;
function order(lines: OfferingOrderLine[], message = "") {
  return buildOfferingOrderNote({ lines, labels, message });
}

describe("Optional order message", () => {
  it("keeps prices descriptive even for multiple items and quantities", () => {
    const coffee = buildOfferingOrderLine({
      ...lunch,
      offeringId: "two",
      name: "Coffee",
      pricePerUnit: "Free",
      unitLabel: null,
    })!;
    const special = buildOfferingOrderLine({
      ...lunch,
      offeringId: "three",
      name: "Special",
      pricePerUnit: null,
    })!;
    expect(order([line, coffee, special], "  Friday please  ")).toEqual({
      ok: true,
      note: "Order\n- 2 × Lunch — 100–200 BTN / serving\n- 2 × Coffee — Free BTN\n- 2 × Special — Price on request / serving\n\nMessage: Friday please",
    });
  });
  it("uses the new denomination even for a numeric price and never totals it", () => {
    const updated = buildOfferingOrderLine({
      ...lunch,
      pricePerUnit: "120.50",
      voucherUoa: "USD",
    })!;
    expect(order([updated])).toEqual({
      ok: true,
      note: "Order\n- 2 × Lunch — 120.50 USD / serving",
    });
  });
  it("keeps notes without an order and enforces the message limit", () => {
    expect(order([], "  Hello ")).toEqual({ ok: true, note: "Message: Hello" });
    expect(order([], "a".repeat(491)).ok).toBe(true);
    expect(order([line], "a".repeat(491))).toEqual({ ok: false, reason: "too-long" });
    expect(order([line, line, line, line])).toEqual({ ok: false, reason: "too-many-items" });
  });
  it.each([{ name: " " }, { quantity: "0" }, { quantity: "1.5" }, { quantity: "-1" }])(
    "rejects malformed items %j",
    (invalid) => {
      expect(buildOfferingOrderLine({ ...lunch, ...invalid })).toBeNull();
      expect(order([{ ...line, ...invalid }])).toEqual({ ok: false, reason: "invalid-line" });
    },
  );
});
