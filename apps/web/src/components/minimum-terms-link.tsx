import { minimumTermsUrls, type TermsKind } from "@clc/core/lib/terms";
import { Trans } from "@lingui/react/macro";

export function MinimumTermsLink({ kind }: { kind: TermsKind }) {
  return (
    <a
      href={minimumTermsUrls[kind]}
      target="_blank"
      rel="noopener noreferrer"
      className="text-sm font-medium text-foreground underline underline-offset-2"
    >
      {kind === "voucher" ? (
        <Trans>Minimum Voucher Terms and Conditions</Trans>
      ) : (
        <Trans>Minimum Pool Terms and Conditions</Trans>
      )}
    </a>
  );
}
