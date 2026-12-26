import { prepare } from "./photos.ts";

export type Photo = Awaited<ReturnType<typeof prepare>>;
export type Product = {
  name: string;
  brand: string;
  color: string;
  price: string;
  currency: string;
  images: string[];
};
export const fallback =
  "No photos were available. Try a direct image link or choose a photo from your device.";

async function request(url: string, signal: AbortSignal) {
  const response = await fetch("/api/import", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Pairly": "1" },
    body: JSON.stringify({ url }),
    signal,
  });
  if (!response.ok) throw Error(fallback);
  return response;
}

export async function fetchProduct(
  url: string,
  signal: AbortSignal,
): Promise<Product | Photo> {
  if (!/^https:\/\//i.test(url))
    throw Error("Use a public product link beginning with https://.");
  const response = await request(url, signal);
  if (response.headers.get("content-type")?.startsWith("image/"))
    return prepare(await response.blob());
  return response.json();
}

async function fetchPhoto(url: string, signal: AbortSignal) {
  const response = await request(url, signal);
  if (!response.headers.get("content-type")?.startsWith("image/"))
    throw Error(fallback);
  return prepare(await response.blob());
}

// Limit concurrent downloads and preserve the shop's photo order across slow connections.
export async function loadPhotos(
  urls: string[],
  signal: AbortSignal,
  show: (photo: Photo) => void,
  readPhoto = fetchPhoto,
) {
  const seen = new Set<string>();
  for (let i = 0; i < urls.length && !signal.aborted; i += 2) {
    const batch = await Promise.allSettled(
      urls.slice(i, i + 2).map((url) => readPhoto(url, signal)),
    );
    for (const result of batch) {
      if (signal.aborted) return;
      if (result.status !== "fulfilled" || seen.has(result.value.original))
        continue;
      seen.add(result.value.original);
      show(result.value);
    }
  }
  if (!signal.aborted && !seen.size) throw Error(fallback);
}
