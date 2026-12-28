import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_POOL_TERMS_URL, poolTermsMode, poolTermsValidators } from "./terms";

describe("pool terms editions", () => {
  it("distinguishes the current edition from legacy values and other agreements", () => {
    expect(poolTermsMode(DEFAULT_POOL_TERMS_URL)).toBe("default");
    for (const value of [
      null,
      undefined,
      "",
      "https://docs.cosmolocal.credit/governance/pool-terms/",
      "https://docs.cosmolocal.credit/governance/pool-terms/v2/",
      "https://docs.cosmolocal.credit/governance/voucher-terms/v1/",
    ]) {
      expect(poolTermsMode(value)).toBe("url");
    }
    expect(poolTermsMode("# Our rules")).toBe("text");
  });
  it("validates the submitted link or text according to the active choice", () => {
    expect(poolTermsValidators("default").onSubmit.safeParse(DEFAULT_POOL_TERMS_URL).success).toBe(
      true,
    );
    expect(poolTermsValidators("url").onBlur.safeParse("example.org/rules").success).toBe(false);
    expect(poolTermsValidators("text").onSubmit.safeParse("a".repeat(5000)).success).toBe(true);
    expect(poolTermsValidators("text").onSubmit.safeParse("a".repeat(5001)).success).toBe(false);
  });
});
