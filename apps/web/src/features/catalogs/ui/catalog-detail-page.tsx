import { Trans, useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { AuthenticatedDetailsGate } from "#/components/auth/authenticated-details-gate";
import { CatalogRefreshError } from "#/components/catalogs/catalog-refresh-error";
import {
  ResourceListingPanel,
  ResourceListingUnavailable,
} from "#/components/regions/resource-listing-panel";
import {
  ResourceMessageButton,
  ResourceOwnerContact,
} from "#/components/messaging/resource-owner-contact";
import { Button } from "#/components/ui/button";
import { CatalogPicture } from "#/components/ui/catalog-picture";
import {
  SheetBackdrop,
  SheetContent,
  SheetHeader,
  SheetPortal,
  SheetRoot,
  SheetTitle,
} from "#/components/ui/sheet";
import { BackChevron } from "#/components/wallet";
import { useCatalogDetail } from "../hooks/use-catalog-detail";
import type { CatalogEditor } from "../hooks/use-catalog-editor";
import { CatalogForm } from "./catalog-form";
import { CatalogMembers } from "./catalog-members";
import { CatalogShareButton } from "./catalog-share-button";
import { ListSkeleton } from "#/components/ui/list-skeleton";

export function CatalogDetailPage({ id, editor }: { id: string; editor?: CatalogEditor }) {
  const { t } = useLingui();
  const [localEditing, setLocalEditing] = useState(false);
  const editing = editor?.editing ?? localEditing;
  const { query, catalog, notFound, canEdit, editCatalog, editQuery } = useCatalogDetail(
    id,
    editing,
  );
  const openEditor = editor?.open ?? (() => setLocalEditing(true));
  const closeEditor = editor?.close ?? (() => setLocalEditing(false));
  return (
    <div className="min-h-[100svh] space-y-5 bg-background px-6 pt-6 pb-bottom-nav">
      <BackChevron label={t`Catalogs`} to="/market" search={{ scope: "catalogs" }} />
      {query.isPending ? (
        <ListSkeleton shape="cards" count={1} label={<Trans>Loading…</Trans>} />
      ) : query.isError && !catalog ? (
        <ResourceListingUnavailable kind="catalog" resourceRef={id}>
          <div className="space-y-3">
            <h1 className="font-heading text-[1.75rem] font-bold leading-tight">
              {notFound ? (
                <Trans>Catalog not found.</Trans>
              ) : (
                <Trans>Couldn't load catalogs.</Trans>
              )}
            </h1>
            <Button
              variant="outline"
              tap
              pending={query.isFetching}
              onClick={() => void query.refetch()}
            >
              <Trans>Retry</Trans>
            </Button>
          </div>
        </ResourceListingUnavailable>
      ) : catalog ? (
        <>
          <header className="flex items-start gap-3">
            <CatalogPicture url={catalog.imageUrl} />
            <div className="min-w-0 flex-1">
              <h1
                dir="auto"
                className="break-words font-heading text-[1.75rem] font-bold leading-tight"
              >
                {catalog.name}
              </h1>
              <div className="mt-2">
                <AuthenticatedDetailsGate>
                  <p dir="auto" className="text-sm text-muted-foreground">
                    {catalog.locationName}
                  </p>
                </AuthenticatedDetailsGate>
              </div>
            </div>
            <CatalogShareButton id={catalog.id} name={catalog.name} className="-me-3 -mt-2" />
          </header>
          <ResourceListingPanel kind="catalog" resourceRef={id} />
          {query.isError ? (
            <CatalogRefreshError retrying={query.isFetching} onRetry={() => void query.refetch()} />
          ) : null}
          {catalog.description ? (
            <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed">
              {catalog.description}
            </p>
          ) : null}
          {catalog.tags.length > 0 ? (
            <div className="flex flex-wrap gap-2" aria-label={t`Tags`}>
              {catalog.tags.map((tag) => (
                <span key={tag} className="border border-border bg-card px-2 py-1 text-xs">
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
          <ResourceMessageButton context={{ kind: "catalog", resourceId: catalog.id }} />
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" tap onClick={openEditor}>
                <Trans>Edit catalog</Trans>
              </Button>
            </div>
          ) : null}
          <CatalogMembers catalogId={id} kind="pool" canEdit={canEdit} />
          <CatalogMembers catalogId={id} kind="voucher" canEdit={canEdit} />
          <ResourceOwnerContact
            ownerAddress={catalog.ownerAddress}
            context={{ kind: "catalog", resourceId: id }}
          />
        </>
      ) : null}
      {(catalog ? canEdit : notFound && editQuery.isEnabled) ? (
        <SheetRoot open={editing} onOpenChange={(open) => (open ? openEditor() : closeEditor())}>
          <SheetPortal>
            <SheetBackdrop />
            <SheetContent>
              <SheetHeader>
                <SheetTitle>
                  <Trans>Edit catalog</Trans>
                </SheetTitle>
              </SheetHeader>
              <div className="overflow-y-auto px-6 pb-8">
                {editing && editCatalog ? (
                  <CatalogForm catalog={editCatalog} onSaved={closeEditor} />
                ) : editQuery.isFetching ? (
                  <ListSkeleton shape="cards" count={1} label={<Trans>Loading…</Trans>} />
                ) : editQuery.isError ? (
                  <Button variant="outline" tap onClick={() => void editQuery.refetch()}>
                    <Trans>Retry</Trans>
                  </Button>
                ) : null}
              </div>
            </SheetContent>
          </SheetPortal>
        </SheetRoot>
      ) : null}
    </div>
  );
}
