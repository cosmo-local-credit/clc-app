import { Trans } from "@lingui/react/macro";
import { Button } from "#/components/ui/button";

export function CatalogRefreshError({
  retrying,
  onRetry,
}: {
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="text-sm">
        <Trans>Couldn't load catalogs.</Trans>
      </p>
      <Button variant="outline" tap pending={retrying} onClick={onRetry}>
        <Trans>Retry</Trans>
      </Button>
    </div>
  );
}
