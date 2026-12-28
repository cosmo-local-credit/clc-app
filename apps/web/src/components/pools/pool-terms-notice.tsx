import { Trans } from "@lingui/react/macro";
import { MinimumTermsLink } from "#/components/minimum-terms-link";

export function PoolTermsNotice() {
  return (
    <div className="grid gap-1 text-xs text-muted-foreground">
      <MinimumTermsLink kind="pool" />
      <p>
        <Trans>
          Vouchers deposited or exchanged into this pool become the property of the pool owner or
          owners.
        </Trans>
      </p>
    </div>
  );
}
