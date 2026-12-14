import { STOCK_LIBRARIES, isStock } from "@/lib/photo";
import type { StoryImage } from "@/lib/types";

/**
 * "Jane Doe on Unsplash": the photographer and the library, each linked, as
 * both Pexels and Unsplash ask. Callers add the words around it ("stock photo,
 * not from the story"). Nothing for a publisher's own photo.
 */
export function StockCredit({ image }: { image: StoryImage }) {
  if (!isStock(image) || !image.credit) return null;
  const library = STOCK_LIBRARIES[image.kind];
  const name = image.credit.replace(/^Photo by\s*/, "").replace(/\s+on (Pexels|Unsplash)$/, "");
  const libraryHref = image.kind === "pexels" ? (image.creditUrl ?? library.home) : library.home;
  return (
    <>
      <a href={image.photographerUrl ?? image.creditUrl} target="_blank" rel="noopener noreferrer">
        {name}
      </a>{" "}
      on{" "}
      <a href={libraryHref} target="_blank" rel="noopener noreferrer">
        {library.name}
      </a>
    </>
  );
}
