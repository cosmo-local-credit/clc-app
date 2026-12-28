import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";

import { VoucherTermsField } from "./vouchers/voucher-terms-field";

// Exercise the callback boundary directly. The normal picker only offers
// current modes, so it cannot send a stale selection from the old form.
const picker = vi.hoisted(() => vi.fn());
vi.mock("#/components/ui/radio-group", () => ({
  RadioGroup: picker,
  RadioGroupRow: () => null,
}));

it("ignores duplicate and obsolete picker events without clearing the issuer's link", () => {
  const onModeChange = vi.fn();
  const onChange = vi.fn();
  const link = "https://kilifi.test/terms";
  render(
    <VoucherTermsField
      mode="url"
      value={link}
      onModeChange={onModeChange}
      onChange={onChange}
      onBlur={vi.fn()}
    />,
  );
  const { onValueChange } = picker.mock.calls[0]![0];
  onValueChange("url");
  onValueChange("default");
  expect(onModeChange).not.toHaveBeenCalled();
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Terms URL")).toHaveProperty("value", link);
  onValueChange("text");
  expect(onModeChange).toHaveBeenCalledExactlyOnceWith("text");
  expect(onChange).toHaveBeenCalledExactlyOnceWith("");
});
