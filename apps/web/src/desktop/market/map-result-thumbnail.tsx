import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { ProgressiveImage } from "#/components/ui/progressive-image";

/** Share one observer across pages. Only queue images within two rows of the scroll area. */
export function useThumbnailObserver(list: RefObject<HTMLDivElement | null>) {
  const observer = useRef<IntersectionObserver | null>(null);
  const pending = useRef(new WeakMap<Element, () => void>());

  useEffect(() => () => observer.current?.disconnect(), []);

  return useCallback(
    (target: Element, load: () => void) => {
      if (typeof IntersectionObserver === "undefined") {
        load();
        return;
      }
      const callbacks = pending.current;
      observer.current ??= new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) callbacks.get(entry.target)?.();
          }
        },
        { root: list.current, rootMargin: "120px 0px" },
      );
      const shared = observer.current;
      callbacks.set(target, load);
      shared.observe(target);
      return () => {
        shared.unobserve(target);
        callbacks.delete(target);
      };
    },
    [list],
  );
}

export function MapResultThumbnail({
  src,
  observe,
  children,
}: {
  src: string;
  observe: ReturnType<typeof useThumbnailObserver> | null;
  children: ReactNode;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<"waiting" | "requested" | "failed">("waiting");

  useEffect(() => {
    if (box.current && state === "waiting" && observe) {
      return observe(box.current, () => setState("requested"));
    }
  }, [observe, state]);

  return (
    <span ref={box} aria-hidden="true" className="relative size-[34px] shrink-0 overflow-hidden">
      {state === "requested" ? (
        <ProgressiveImage
          src={src}
          alt=""
          loading="lazy"
          fetchPriority="low"
          loadingPlaceholder={children}
          onError={() => setState("failed")}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        children
      )}
    </span>
  );
}
