import { DEFAULT_VOUCHER_TERMS_URL } from "@clc/core/features/vouchers/terms";
import { Trans, useLingui } from "@lingui/react/macro";

import { TermsField, type TermsFieldProps } from "#/components/terms-field";

export function DefaultVoucherTermsLink() {
  return (
    <a
      href={DEFAULT_VOUCHER_TERMS_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="text-sm font-medium text-foreground underline underline-offset-2"
    >
      <Trans>View default voucher terms</Trans>
    </a>
  );
}

export function VoucherTermsField(props: TermsFieldProps) {
  const { t } = useLingui();
  return (
    <TermsField
      {...props}
      defaultUrl={DEFAULT_VOUCHER_TERMS_URL}
      defaultLabel={<Trans>Use default voucher terms and conditions</Trans>}
      preview={<DefaultVoucherTermsLink />}
      textLabel={<Trans>Shown to anyone holding this voucher</Trans>}
      placeholder={t`Redeemable at our stall on market days...`}
    />
  );
}
