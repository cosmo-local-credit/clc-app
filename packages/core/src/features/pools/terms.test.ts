import { describe, expect, it } from "vite-plus/test";
import { minimumTermsUrls, additionalTerms, termsForUpdate } from "../../lib/terms";
import { poolTermsMode, poolTermsValidators } from "./terms";

describe("pool terms editions", () => {
  it("distinguishes the current edition from legacy values and other agreements", () => {
    expect(poolTermsMode(minimumTermsUrls.pool)).toBe("url");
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
    expect(poolTermsValidators("url").onSubmit.safeParse("").success).toBe(true);
    expect(poolTermsValidators("url").onBlur.safeParse("example.org/rules").success).toBe(false);
    expect(poolTermsValidators("text").onSubmit.safeParse("a".repeat(5000)).success).toBe(true);
    expect(poolTermsValidators("text").onSubmit.safeParse("a".repeat(5001)).success).toBe(false);
  });
});

describe.each(["pool", "voucher"] as const)("%s minimum and additional terms", (kind) => {
  const minimum = minimumTermsUrls[kind];
  it("keeps existing minimum links on save without showing a duplicate", () => {
    for (const old of [minimum, minimum.slice(0, -1)]) {
      expect(additionalTerms(kind, old)).toBe("");
      expect(termsForUpdate(kind, old, "")).toBe(old);
      expect(termsForUpdate(kind, old, "Written terms")).toBe("Written terms");
    }
  });

  it("keeps different agreements visible and lets issuers remove their own additions", () => {
    for (const old of [
      "Written terms",
      minimum + "other/",
      "https://example.org/rules",
      minimum.replace("v1/", "v2/"),
      minimumTermsUrls[kind === "pool" ? "voucher" : "pool"],
    ]) {
      expect(additionalTerms(kind, old)).toBe(old);
      expect(termsForUpdate(kind, old, "")).toBe("");
    }
    expect(additionalTerms(kind, null)).toBe("");
    expect(additionalTerms(kind, "   ")).toBe("");
    expect(additionalTerms(kind, "  " + minimum + " ")).toBe("");
    expect(additionalTerms(kind, "  Local terms  ")).toBe("  Local terms  ");
    expect(termsForUpdate(kind, undefined, "")).toBe("");
  });
});
