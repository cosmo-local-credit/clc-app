import { normalizeUserPool } from "@clc/api/features/pools/client";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";
import { PoolProfileSide } from "./pool-profile-desk";

const fixture = vi.hoisted(() => ({
  handleSubmit: vi.fn(),
  listing: { ready: false, required: true, query: { isError: false } },
}));
vi.mock("#/features/pools/hooks/use-pool-profile-form", () => ({
  usePoolProfileForm: () => ({
    form: { handleSubmit: fixture.handleSubmit },
    imageBusy: false,
    inFlight: false,
    listing: fixture.listing,
  }),
}));
vi.mock("#/features/pools/ui/pool-profile-fields", () => ({
  PoolProfileFields: () => <input aria-label="Pool name" />,
}));

it("holds desktop Save until the listing policy is verified", () => {
  const pool = normalizeUserPool({ address: "0x0000000000000000000000000000000000000001" })!;
  const view = render(<PoolProfileSide pool={pool} onClose={vi.fn()} />);
  expect(screen.getByText("Checking listing requirements…")).toBeTruthy();
  const save = screen.getByRole("button", { name: "Save changes" });
  expect(save).toHaveProperty("disabled", true);
  fireEvent.click(save);
  expect(fixture.handleSubmit).not.toHaveBeenCalled();
  fixture.listing.ready = true;
  view.rerender(<PoolProfileSide pool={pool} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(fixture.handleSubmit).toHaveBeenCalledOnce();
});
