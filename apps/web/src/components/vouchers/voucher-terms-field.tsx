import { MinimumTermsLink } from "#/components/minimum-terms-link";
import { Trans, useLingui } from "@lingui/react/macro";

import { TermsField, type TermsFieldProps } from "#/components/terms-field";

export function VoucherTermsField(props: TermsFieldProps) {
  const { t } = useLingui();
  return (
    <TermsField
      {...props}
      preview={
        <>
          <MinimumTermsLink kind="voucher" />
          <p>
            <Trans>
              These terms apply to every voucher. Any additional terms must be consistent with them.
            </Trans>
          </p>
        </>
      }
      textLabel={<Trans>Shown to anyone holding this voucher</Trans>}
      placeholder={t`Redeemable at our stall on market days...`}
    />
  );
}
