import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { CatalogPicture } from "./catalog-picture";

describe("CatalogPicture", () => {
  it("keeps a static book in the thumbnail until a photo loads", () => {
    const { container, rerender } = render(<CatalogPicture url={null} />);
    const book = () => container.querySelector("svg");
    expect(book()).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();

    rerender(<CatalogPicture url="https://images.example/broken.webp" />);
    const failed = container.querySelector("img") as HTMLImageElement;
    expect(book()).not.toBeNull();
    fireEvent.error(failed);
    expect(book()).not.toBeNull();
    expect(container.querySelector("[data-slot=skeleton]")).toBeNull();

    rerender(<CatalogPicture url="https://images.example/catalog.webp" size={56} />);
    const photo = container.querySelector("img") as HTMLImageElement;
    expect(photo.parentElement?.classList.contains("relative")).toBe(true);
    expect(book()).not.toBeNull();
    fireEvent.load(photo);
    expect(photo.dataset.state).toBe("loaded");
    expect(book()).toBeNull();
  });
});
