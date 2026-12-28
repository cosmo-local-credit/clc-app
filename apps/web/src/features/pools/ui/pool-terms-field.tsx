import { Trans, useLingui } from "@lingui/react/macro";

import { TermsField, type TermsFieldProps } from "#/components/terms-field";
import { PoolTermsNotice } from "#/components/pools/pool-terms-notice";

export function PoolTermsField({ editing, ...props }: TermsFieldProps & { editing?: boolean }) {
  const { t } = useLingui();
  return (
    <TermsField
      {...props}
      preview={
        <>
          <PoolTermsNotice />
          <p>
            <Trans>
              These terms apply to every pool. Any additional terms must be consistent with them.
            </Trans>
          </p>
        </>
      }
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
