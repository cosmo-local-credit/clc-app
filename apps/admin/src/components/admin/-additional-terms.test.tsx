import { minimumTermsUrls } from "@clc/core/lib/terms";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { TermsRows } from "./additional-terms";

describe.each(["voucher", "pool"] as const)("admin %s details", (kind) => {
  it("shows a single minimum link with or without a saved link", () => {
    const minimum = minimumTermsUrls[kind];
    const show = (value: string | null) => (
      <dl>
        <TermsRows kind={kind} value={value} />
      </dl>
    );
    const view = render(show(null));
    for (const value of [null, "", minimum]) {
      view.rerender(show(value));
      expect(screen.getByRole("link").getAttribute("href")).toBe(minimum);
      expect(screen.queryByText("Additional terms")).toBeNull();
    }
    view.rerender(show("Open on market days"));
    expect(screen.getByText("Open on market days")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe(minimum);
    view.rerender(show("https://example.org/extra"));
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      minimum,
      "https://example.org/extra",
    ]);
  });
});
