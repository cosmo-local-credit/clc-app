import { DEFAULT_POOL_TERMS_URL } from "@clc/core/features/pools/terms";
import { Trans } from "@lingui/react/macro";

export function DefaultPoolTermsLink() {
  return (
    <a
      href={DEFAULT_POOL_TERMS_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="text-sm font-medium text-foreground underline underline-offset-2"
    >
      <Trans>View default pool terms</Trans>
    </a>
  );
}

export function PoolTermsNotice() {
  return (
    <div className="grid gap-1 text-xs text-muted-foreground">
      <p>
        <Trans>
          Vouchers deposited or exchanged into this pool become the property of the pool owner or
          owners.
        </Trans>
      </p>
      <DefaultPoolTermsLink />
    </div>
  );
}
