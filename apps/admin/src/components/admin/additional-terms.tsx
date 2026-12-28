import { isHttpUrl, TERMS_TEXT_MAX } from "@clc/core/lib/contact";
import {
  additionalTerms,
  minimumTermsUrls,
  type TermsMode,
  type TermsKind,
} from "@clc/core/lib/terms";
import { useRef } from "react";

import { Input } from "#/components/ui/input";
import { Textarea } from "#/components/ui/textarea";
import { RecordExternalLink, RecordRow } from "./record-fields";

export function MinimumTermsLink({ kind }: { kind: TermsKind }) {
  return (
    <a
      className="text-sm font-medium underline underline-offset-2"
      href={minimumTermsUrls[kind]}
      target="_blank"
      rel="noopener noreferrer"
    >
      {kind === "pool"
        ? "Minimum Pool Terms and Conditions"
        : "Minimum Voucher Terms and Conditions"}
    </a>
  );
}

export function TermsRows({ kind, value }: { kind: TermsKind; value: string | null | undefined }) {
  const extra = additionalTerms(kind, value);
  return (
    <>
      <RecordRow label="Minimum terms">
        <MinimumTermsLink kind={kind} />
      </RecordRow>
      {extra &&
        (isHttpUrl(extra) ? (
          <RecordRow label="Additional terms">
            <RecordExternalLink href={extra} />
          </RecordRow>
        ) : (
          <div className="border-border border-b py-2 text-sm">
            <dt className="text-muted-foreground">Additional terms</dt>
            <dd className="whitespace-pre-wrap wrap-anywhere">{extra}</dd>
          </div>
        ))}
    </>
  );
}

export function AdditionalTermsInput({
  kind,
  mode,
  onModeChange,
  id,
  value,
  onBlur,
  onChange,
  invalid,
}: {
  kind: TermsKind;
  mode: TermsMode;
  onModeChange: (mode: TermsMode) => void;
  id: string;
  value: string;
  onBlur: () => void;
  onChange: (value: string) => void;
  invalid: boolean;
}) {
  const drafts = useRef({ url: "", text: "" });
  function select(next: TermsMode) {
    drafts.current[mode] = value;
    onModeChange(next);
    onChange(drafts.current[next]);
  }

  return (
    <div className="grid gap-2">
      <MinimumTermsLink kind={kind} />
      <p className="text-xs text-muted-foreground">
        These terms apply to every {kind}. Any additional terms must be consistent with them.
      </p>
      <fieldset className="flex flex-wrap gap-3 text-sm">
        <legend className="sr-only">Additional terms format</legend>
        <label className="flex items-center gap-1">
          <input
            type="radio"
            name={id + "-format"}
            checked={mode === "url"}
            onChange={() => select("url")}
          />
          Provide a link
        </label>
        <label className="flex items-center gap-1">
          <input
            type="radio"
            name={id + "-format"}
            checked={mode === "text"}
            onChange={() => select("text")}
          />
          Write additional terms
        </label>
      </fieldset>
      {mode === "url" ? (
        <Input
          id={id}
          type="url"
          placeholder="https://example.com/terms"
          value={value}
          maxLength={TERMS_TEXT_MAX}
          onBlur={onBlur}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
        />
      ) : (
        <Textarea
          id={id}
          rows={4}
          value={value}
          maxLength={TERMS_TEXT_MAX}
          onBlur={onBlur}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
        />
      )}
    </div>
  );
}
