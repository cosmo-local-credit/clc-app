import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

const auth = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const owner = vi.hoisted(() => ({ canManage: false }));

vi.mock("#/features/auth/hooks/use-auth-status", () => ({
  useAuthStatus: () => auth.current,
}));
vi.mock("#/features/ownership/hooks/use-asset-owner-info", () => ({
  useAssetOwnerInfo: () => ({ info: undefined, canManage: owner.canManage }),
}));

import type { MarketVoucherDetail } from "@clc/api/features/market/client";

import { useCanEditVoucher } from "./voucher-info";

const VOUCHER = "0x3fA1000000000000000000000000000000000c92";
const detail = {
  ownerAddress: "0x2a22f9c3b484c3629090FeED35F17Ff8F88f76F0",
  chainId: 100,
} as unknown as MarketVoucherDetail;

function getControls(role: string | undefined, canManage = false, canViewHolders?: boolean) {
  auth.current = {
    isAuthenticated: true,
    session: { address: "0x1111111111111111111111111111111111111111", role },
  };
  owner.canManage = canManage;
  return renderHook(() => useCanEditVoucher(VOUCHER, { ...detail, canViewHolders })).result.current;
}

describe("useCanEditVoucher", () => {
  it("lets either administrative role correct a voucher it does not own", () => {
    expect(getControls("ADMIN").canEdit).toBe(true);
    expect(getControls("SUPERADMIN").canEdit).toBe(true);
  });

  it("leaves an ordinary account to the owner or a signer for the owner", () => {
    expect(getControls("USER").canEdit).toBe(false);
    expect(getControls(undefined).canEdit).toBe(false);
    expect(getControls("USER", true).canEdit).toBe(true);
  });

  it("makes staff holder access independent of editing authority", () => {
    const granted = getControls("REGIONAL_ADMIN", false, true);
    expect(granted.holderAccess).toEqual({
      viewer: "0x1111111111111111111111111111111111111111",
      chainId: 100,
    });
    expect(granted.canEdit).toBe(false);
    const adminWithoutGrant = getControls("ADMIN");
    expect(adminWithoutGrant.canEdit).toBe(true);
    expect(adminWithoutGrant.holderAccess).toBeUndefined();
  });
});
