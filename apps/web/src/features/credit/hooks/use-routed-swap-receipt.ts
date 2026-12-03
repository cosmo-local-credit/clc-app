import { routedSwapQueryOptions } from "@clc/api/features/credit-router/queries";
import { poolQueryOptions } from "@clc/api/features/pools/queries";
import { createRelayerClient } from "@clc/api/features/relayer/client";
import { formatTokenAmount, formatTokenAmountFixed } from "@clc/core/features/wallet/logic";
import { explorerTxUrl } from "@clc/core/lib/constants/chains";
import { isTerminalOtxFailure } from "@clc/core/lib/otx";
import { useLingui } from "@lingui/react/macro";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { isAddress, zeroAddress } from "viem";

import { useAuthStatus } from "#/features/auth/hooks/use-auth-status";
import { useOtxTracking } from "#/features/auth/hooks/use-otx-tracking";
import { useVoucherLabels } from "#/features/credit/hooks/use-voucher-labels";
import { useCurrentMarketVoucherDetail } from "#/features/home/hooks/use-market-voucher-detail";
import { formatPoolSwapFee } from "#/features/pools/logic/pool-swap-fees";
import { creditRouterClient } from "#/lib/api/credit-router";
import { poolsClient } from "#/lib/api/pools";
import { CHAIN_INFO } from "#/lib/chain";
import { RELAYER_URL } from "#/lib/relayer-config";

const relayerClient = createRelayerClient(RELAYER_URL);

/** One wallet-scoped observer above the layout switch, including after a reload. */
export function useRoutedSwapReceipt(trackingId: string, credit?: 1) {
  const { i18n } = useLingui();
  const locale = i18n.locales?.[0] ?? i18n.locale;
  const navigate = useNavigate();
  const auth = useAuthStatus();
  const wallet = auth.isAuthenticated ? (auth.address?.toLowerCase() ?? "") : "";
  const query = useQuery(routedSwapQueryOptions(creditRouterClient, wallet, trackingId));
  const receipt = wallet && query.data?.swap.wallet.toLowerCase() === wallet ? query.data : null;
  const swap = receipt?.swap;
  const status = swap?.status ?? "";
  const terminal = status === "SUCCESS" || isTerminalOtxFailure(status);
  const { outcome } = useOtxTracking(swap && !terminal ? trackingId : null, {
    queryKey: "routed-swap-relay-track",
    queryFn: async (id) => (await relayerClient.trackRelay(id)).result,
  });

  const finalToken = swap?.tokenOut.toLowerCase();
  // The final voucher supplies both its display units and current issuer. Use
  // one fresh read for it, so a labels query cannot win the fetch with a cached owner.
  const voucher = useCurrentMarketVoucherDetail(swap?.tokenOut);
  const labels = useVoucherLabels(
    swap
      ? [swap.tokenIn, ...swap.hops.map((hop) => hop.tokenOut)].filter(
          (token) => token.toLowerCase() !== finalToken,
        )
      : [],
  );
  const labelFor = (address: string) => {
    const key = address.toLowerCase();
    return key === finalToken ? voucher.data : labels.get(key);
  };
  const pools = [...new Set((swap?.hops ?? []).map((hop) => hop.pool.toLowerCase()))];
  const poolNames = useQueries({
    queries: pools.map((pool) => poolQueryOptions(poolsClient, pool)),
    combine: (results) =>
      new Map(pools.map((pool, index) => [pool, results[index]?.data?.name ?? null])),
  });
  const amount = (address: string, raw: string | null, exact = false) => {
    const label = labelFor(address);
    if (raw === null || label?.decimals == null) return "—";
    const digits = exact
      ? formatTokenAmount(raw, label.decimals, label.decimals).split(".")[1]
      : "";
    return `${formatTokenAmountFixed(raw, label.decimals, Math.max(2, digits?.length ?? 0), locale)} ${label.symbol}`;
  };
  const fee = (address: string, raw: string | null) => {
    const label = labelFor(address);
    if (raw === null || label?.decimals == null) return "—";
    return `${formatPoolSwapFee(raw, label.decimals, locale)} ${label.symbol}`;
  };

  const failed = !!swap && (isTerminalOtxFailure(status) || outcome.kind === "error");
  const confirmed = !!swap && !failed && (status === "SUCCESS" || outcome.kind === "success");
  const firstHop = swap?.hops[0];
  const lastHop = swap?.hops.at(-1);
  const settled = receipt?.settled === true && swap?.hops.length === swap?.hopCount;
  const settledReceived = lastHop?.settledAt ? lastHop.amountOut : null;
  const receivedByWallet =
    swap?.recipient.toLowerCase() === wallet &&
    lastHop?.recipient.toLowerCase() === wallet &&
    lastHop?.tokenOut.toLowerCase() === finalToken;
  const send =
    confirmed &&
    settled &&
    receivedByWallet &&
    settledReceived !== null &&
    BigInt(settledReceived) > 0n &&
    voucher.data?.decimals != null
      ? {
          token: swap.tokenOut,
          amount: formatTokenAmount(settledReceived, voucher.data.decimals, voucher.data.decimals),
        }
      : null;
  const issuer = voucher.data?.ownerAddress;
  // A paused lookup can still report success with a cached issuer.
  const redeem =
    send &&
    voucher.isSuccess &&
    voucher.isFetchedAfterMount &&
    voucher.fetchStatus === "idle" &&
    issuer &&
    isAddress(issuer) &&
    issuer !== zeroAddress
      ? {
          ...send,
          recipient: issuer,
          returnSwapTrackingId: trackingId,
          returnSwapCredit: credit,
        }
      : null;

  const txHash = swap?.txHash ?? (outcome.kind === "success" ? outcome.otx.txHash || null : null);
  const receivedLabel = swap
    ? amount(swap.tokenOut, settledReceived ?? swap.minAmountOut, settledReceived !== null)
    : "—";
  return {
    swap,
    bridgeRemainder: receipt?.bridgeRemainder ?? [],
    failed,
    confirmed,
    settling: confirmed && !settled,
    failureMessage: failed && outcome.kind === "error" ? outcome.error : null,
    missing: !swap && (query.isSuccess || query.isError),
    loading: !swap && !query.isError && query.isPending && !!wallet,
    error: query.isError ? query.error : null,
    retrying: query.isFetching,
    retry: () => void query.refetch(),
    locale,
    amount,
    fee,
    symbol: (address: string) => labelFor(address)?.symbol ?? "—",
    poolName: (address: string) => poolNames.get(address.toLowerCase()) ?? address,
    reviewPools: confirmed && settled ? pools : [],
    spent: firstHop?.settledAmountIn ?? swap?.amountIn ?? null,
    hasReceivedAmount: settledReceived !== null,
    receivedLabel,
    shareAmounts:
      swap && firstHop?.settledAmountIn && settledReceived && settled
        ? {
            sentLabel: amount(swap.tokenIn, firstHop.settledAmountIn),
            amountLabel: receivedLabel,
          }
        : null,
    block: swap?.hops.find((hop) => hop.block !== null)?.block ?? null,
    txHash,
    explorerUrl: swap && txHash ? explorerTxUrl(CHAIN_INFO, txHash) : null,
    voucherSymbol: voucher.data?.symbol,
    send,
    redeem,
    voucherError: confirmed && receivedByWallet && voucher.isError ? voucher.error : null,
    checkingVoucher: voucher.isFetching,
    retryVoucher: () => void voucher.refetch(),
    done: () => void navigate({ to: "/", search: { tab: "activity" }, replace: true }),
  };
}

export type RoutedReceipt = ReturnType<typeof useRoutedSwapReceipt>;
