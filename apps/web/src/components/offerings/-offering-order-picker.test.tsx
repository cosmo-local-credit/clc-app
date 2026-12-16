import type { Offering } from "@clc/api/features/offerings/client";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";

import {
  OfferingOrderPicker,
  type OfferingOrderQuantities,
  selectedOfferingOrderLines,
} from "./offering-order-picker";

const VOUCHER = "0x1111111111111111111111111111111111111111" as const;

function offering(id: string, name: string, pricePerUnit: string | null): Offering {
  return {
    id,
    sourceId: null,
    voucherId: "voucher-1",
    voucherAddress: VOUCHER,
    voucherName: "Market voucher",
    voucherSymbol: "MKT",
    voucherUoa: "KES",
    priceInUnitOfAccount: pricePerUnit,
    voucherDecimals: 6,
    sellerAddress: VOUCHER,
    name,
    description: "",
    quantity: "1",
    unit: "item",
    unitLabel: "item",
    frequency: null,
    pricePerUnit,
    available: true,
    locationName: null,
    geoLat: null,
    geoLng: null,
    imageUrl: null,
    tags: [],
  };
}

function Picker({ offerings }: { offerings: Offering[] }) {
  const [quantities, setQuantities] = useState<OfferingOrderQuantities>({});
  return (
    <OfferingOrderPicker
      offerings={offerings}
      quantities={quantities}
      onQuantitiesChange={setQuantities}
      voucherUoa="KES"
    />
  );
}

describe("OfferingOrderPicker", () => {
  it("keeps a range and its currency in the picker and order when only the Offer supplies the currency", () => {
    const offers = [{ ...offering("one", "Repair", "100–200"), unit: null, unitLabel: null }];
    const quantities = { one: "2" };
    render(
      <OfferingOrderPicker
        offerings={offers}
        quantities={quantities}
        onQuantitiesChange={() => {}}
        voucherUoa={null}
      />,
    );
    expect(screen.getByText("100–200 KES")).toBeTruthy();
    expect(selectedOfferingOrderLines(offers, quantities, { voucherUoa: null })).toMatchObject([
      { quantity: "2", unitLabel: null, unitPrice: { value: "100–200", unit: "KES" } },
    ]);
  });

  it("limits an order to three distinct offerings and keeps the per-unit price when quantity changes", () => {
    render(
      <Picker
        offerings={[
          offering("one", "One", "10"),
          offering("two", "Two", "20"),
          offering("three", "Three", "30"),
          offering("four", "Four", "40"),
        ]}
      />,
    );

    for (const name of ["One", "Two", "Three"]) {
      fireEvent.click(screen.getByRole("checkbox", { name: new RegExp(`Add ${name} to order`) }));
    }

    expect(
      screen.getByRole("checkbox", { name: /Add Four to order/ }).getAttribute("aria-disabled"),
    ).toBe("true");
    expect(screen.getByText("10 KES / item")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Increase One quantity" }));
    expect(screen.getByLabelText("One quantity").textContent).toBe("2");
    expect(screen.getByText("10 KES / item")).toBeTruthy();
    expect(screen.queryByText("70 KES")).toBeNull();
  });

  it("allows an offering with price on request", () => {
    render(<Picker offerings={[offering("one", "Price by arrangement", null)]} />);
    const checkbox = screen.getByRole("checkbox", { name: /Add Price by arrangement to order/ });
    expect(checkbox.getAttribute("aria-disabled")).not.toBe("true");

    fireEvent.click(checkbox);
    expect(screen.getByText("Price on request")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Increase Price by arrangement quantity" }),
    ).toBeTruthy();
  });

  it("shows authored text without calculated totals for mixed orders", () => {
    render(
      <Picker
        offerings={[offering("one", "Fixed", "100–200"), offering("two", "By arrangement", null)]}
      />,
    );

    fireEvent.click(screen.getByRole("checkbox", { name: /Add Fixed to order/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Add By arrangement to order/ }));

    expect(screen.getByText("100–200 KES / item")).toBeTruthy();
    expect(screen.queryByText("Priced subtotal")).toBeNull();
    expect(screen.queryByText("Order total")).toBeNull();
  });
});
