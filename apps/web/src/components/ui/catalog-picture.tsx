import { RiBookOpenLine } from "react-icons/ri";

import { cn } from "#/lib/utils";
import { ProgressiveImage } from "./progressive-image";

const sizeClass = { 34: "size-[34px]", 36: "size-9", 56: "size-14", 64: "size-16" };

/** A static book stays visible until the catalog photo actually loads. */
export function CatalogPicture({
  url,
  size = 64,
  loading,
}: {
  url: string | null;
  size?: keyof typeof sizeClass;
  loading?: "lazy";
}) {
  const book = (
    <RiBookOpenLine className={cn("text-muted-foreground", size < 56 ? "size-4" : "size-6")} />
  );
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden border border-border bg-card",
        sizeClass[size],
      )}
    >
      {url ? (
        <ProgressiveImage
          key={url}
          src={url}
          alt=""
          width={size}
          height={size}
          loading={loading}
          loadingPlaceholder={book}
          className="absolute inset-0 size-full object-cover transition-none"
        />
      ) : (
        book
      )}
    </span>
  );
}
