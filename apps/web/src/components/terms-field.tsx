import type { TermsMode } from "@clc/core/lib/terms";
import type { ReactNode } from "react";
import { TERMS_TEXT_MAX } from "@clc/core/lib/contact";
import { Trans, useLingui } from "@lingui/react/macro";
import { useId, useRef } from "react";

import { FieldError } from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import { MarkdownEditor } from "#/components/ui/markdown-editor";
import { RadioGroup, RadioGroupRow } from "#/components/ui/radio-group";

export type TermsFieldProps = {
  mode: TermsMode;
  value: string;
  error?: string | null;
  onModeChange: (mode: TermsMode) => void;
  onChange: (value: string) => void;
  onBlur: () => void;
};

/** Both create and edit use one stored value. Switching modes keeps drafts
 * separate and never submits the hidden editor's content. */
export function TermsField({
  preview,
  textLabel,
  placeholder,
  mode,
  value,
  error,
  onModeChange,
  onChange,
  onBlur,
}: TermsFieldProps & {
  preview: ReactNode;
  textLabel: ReactNode;
  placeholder: string;
}) {
  const { t } = useLingui();
  const id = useId();
  const drafts = useRef({ url: "", text: "" });

  return (
    <div className="grid gap-1.5">
      <p id={id} className="text-sm font-medium">
        <Trans>Additional Terms and Conditions (optional)</Trans>
      </p>
      <div className="grid gap-1 text-xs text-muted-foreground">{preview}</div>
      <RadioGroup
        aria-labelledby={id}
        value={mode}
        onValueChange={(next) => {
          if (next === mode || (next !== "url" && next !== "text")) return;
          drafts.current[mode] = value;
          onModeChange(next);
          onChange(drafts.current[next]);
        }}
        className="gap-0 border border-border bg-card"
      >
        <RadioGroupRow value="url" label={<Trans>Provide a link</Trans>} />
        <RadioGroupRow value="text" label={<Trans>Write additional terms</Trans>} />
      </RadioGroup>
      {mode === "text" ? (
        <div>
          <label
            id={`${id}-label`}
            htmlFor={`${id}-text`}
            className="mb-1.5 block text-muted-foreground text-xs"
          >
            {textLabel}
          </label>
          <MarkdownEditor
            id={`${id}-text`}
            aria-labelledby={`${id}-label`}
            aria-invalid={Boolean(error)}
            maxLength={TERMS_TEXT_MAX}
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            placeholder={placeholder}
          />
        </div>
      ) : (
        <Input
          dir="ltr"
          type="url"
          inputMode="url"
          autoComplete="url"
          aria-label={t`Terms URL`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          placeholder="https://example.com/terms"
          aria-invalid={Boolean(error)}
        />
      )}
      {error ? <FieldError error={error} /> : null}
    </div>
  );
}
