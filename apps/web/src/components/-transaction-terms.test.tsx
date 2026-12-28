import { minimumTermsUrls } from "@clc/core/lib/terms";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vite-plus/test";

import { TransactionVoucherTerms } from "./transaction-terms";

it("links each distinct voucher once and clears the links when the selection disappears", () => {
  const address = "0xAa11111111111111111111111111111111111111";
  const other = "0xbb22222222222222222222222222222222222222";
  const { rerender } = render(
    <TransactionVoucherTerms
      vouchers={[
        { contractAddress: address, symbol: "A" },
        { contractAddress: address.toLowerCase(), symbol: "A" },
        { contractAddress: other, symbol: "" },
      ]}
    />,
  );
  const links = screen.getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href")?.toLowerCase())).toEqual([
    minimumTermsUrls.voucher,
    `/vouchers/${address.toLowerCase()}?tab=info`,
    `/vouchers/${other}?tab=info`,
  ]);
  expect(links[2].textContent).toContain(other);
  expect(links.every((link) => link.getAttribute("target") === "_blank")).toBe(true);

  rerender(<TransactionVoucherTerms vouchers={[undefined, { symbol: "A" }]} />);
  expect(screen.queryByRole("link")).toBeNull();
});
