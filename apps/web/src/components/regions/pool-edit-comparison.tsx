import { type PoolListingSnapshot, poolListingChanges } from "@clc/core/features/regions/logic";
import { Trans, useLingui } from "@lingui/react/macro";
import { Suspense, useState } from "react";

import { Button } from "#/components/ui/button";
import { LocationMap } from "#/components/ui/location-map.lazy";

import { SectionHeading } from "#/components/ui/section-heading";

export function PoolEditComparison({
  published,
  proposed,
}: {
  published: Partial<PoolListingSnapshot>;
  proposed: PoolListingSnapshot;
}) {
  const { t } = useLingui();
  const [showPins, setShowPins] = useState(false);
  const changes = poolListingChanges(published, proposed);
  const labels = {
    name: t`Display name`,
    description: t`Description`,
    terms: t`Terms`,
    unitOfAccount: t`Unit of account`,
    locationName: t`Location`,
    pin: t`Map pin`,
    tags: t`Tags`,
    imageUrl: t`Logo`,
    bannerUrl: t`Banner`,
  };
  return (
    <div className="space-y-2">
      <SectionHeading as="h3" variant="group">
        <Trans>Proposed listing changes</Trans>
      </SectionHeading>
      {changes.some(({ field }) => field === "pin") ? (
        <Button
          type="button"
          variant="outline"
          tap
          aria-expanded={showPins}
          onClick={() => setShowPins(!showPins)}
        >
          {showPins ? <Trans>Hide map pins</Trans> : <Trans>Compare map pins</Trans>}
        </Button>
      ) : null}
      <dl className="divide-y divide-border text-sm">
        {changes.map(({ field, before, after }) => (
          <div key={field} className="space-y-1 py-2">
            <dt className="font-semibold">{labels[field]}</dt>
            <dd className="grid grid-cols-2 gap-2">
              {([before, after] as const).map((value, index) => (
                <div key={index} className="min-w-0 space-y-1">
                  <p className="text-xs text-muted-foreground">
                    {index === 0 ? <Trans>Published</Trans> : <Trans>Proposed</Trans>}
                  </p>
                  {field === "pin" && showPins && value ? (
                    <Suspense
                      fallback={
                        <p className="text-xs text-muted-foreground">
                          <Trans>Loading map…</Trans>
                        </p>
                      }
                    >
                      <LocationMap
                        lat={index === 0 ? published.geoLat : proposed.geoLat}
                        lng={index === 0 ? published.geoLng : proposed.geoLng}
                        markerResource="pool"
                        className="h-36"
                      />
                    </Suspense>
                  ) : null}
                  {(field === "imageUrl" || field === "bannerUrl") && value ? (
                    <img
                      className="max-h-28 max-w-full object-contain"
                      src={value}
                      alt={labels[field]}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <p
                      className="whitespace-pre-wrap break-words"
                      dir={field === "pin" ? "ltr" : undefined}
                    >
                      {value || "—"}
                    </p>
                  )}
                </div>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
