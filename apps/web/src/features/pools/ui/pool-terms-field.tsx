import { DEFAULT_POOL_TERMS_URL } from "@clc/core/features/pools/terms";
import { Trans, useLingui } from "@lingui/react/macro";

import { TermsField, type TermsFieldProps } from "#/components/terms-field";
import { PoolTermsNotice } from "#/components/pools/pool-terms-notice";

export function PoolTermsField({ editing, ...props }: TermsFieldProps & { editing?: boolean }) {
  const { t } = useLingui();
  return (
    <TermsField
      {...props}
      defaultUrl={DEFAULT_POOL_TERMS_URL}
      defaultLabel={<Trans>Use default pool terms and conditions</Trans>}
      preview={<PoolTermsNotice />}
      textLabel={
        editing ? (
          <Trans>Shown to anyone using this pool</Trans>
        ) : (
          <Trans>Shown to anyone joining this pool</Trans>
        )
      }
      placeholder={t`Describe the rules for joining and using this pool...`}
    />
  );
}
