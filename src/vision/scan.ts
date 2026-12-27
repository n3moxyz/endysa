import {
  clean,
  fit,
  refine,
  resolution,
  unpack,
  type Picture,
  type Scene,
} from "./labels";
import { refineSeam } from "./fit";

export const sample = "/street.webp";
export const example = "/portrait.webp";
export type Status = (status: string) => void;
let worker: Worker | undefined, release: number;
const unavailable =
  "Couldn’t start photo analysis. Check your connection and try again, or cut out an item by hand.";

export function canvas(width: number, height: number, read = false) {
  const surface = document.createElement("canvas");
  surface.width = width;
  surface.height = height;
  const ctx = surface.getContext("2d", { willReadFrequently: read });
  if (!ctx) throw Error("Couldn’t open this image. Try a smaller photo.");
  return ctx;
}
export async function decode(src: string) {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
  } catch {
    throw Error("Couldn’t open this photo. Try a JPEG, PNG or WebP.");
  }
  return img;
}

export async function readPhoto(src: string, max = 1280): Promise<Picture> {
  const img = await decode(src);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale)),
    h = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas(w, h, true);
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}
function terminate() {
  window.clearTimeout(release);
  worker?.terminate();
  worker = undefined;
}
// A single foreground scan owns the worker. Cancel frees the model and any in-flight pixels.
function predict(
  rgba: Uint8ClampedArray,
  signal: AbortSignal,
  show: Status,
  single = false,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    window.clearTimeout(release);
    if (worker?.onmessage) {
      reject(Error("Finish the current scan first."));
      return;
    }
    const w = (worker ??= new Worker(
      new URL("./scan.worker.ts", import.meta.url),
      { type: "module" },
    ));
    const cancel = () => finish();
    let timer = window.setTimeout(cancel, 90000);
    function finish(result?: Uint8Array) {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      w.onmessage = w.onerror = null;
      if (!result) {
        terminate();
        reject(signal.aborted ? signal.reason : Error(unavailable));
        return;
      }
      release = window.setTimeout(terminate, 45000);
      resolve(result);
    }
    signal.addEventListener("abort", cancel, { once: true });
    w.onerror = cancel;
    w.onmessage = ({ data }) => {
      if (data.status) {
        window.clearTimeout(timer);
        timer = window.setTimeout(cancel, 90000);
        show(data.status);
      } else finish(data.mask);
    };
    w.postMessage({ rgba, single }, [rgba.buffer]);
  });
}
export async function isolateItem(
  photo: Picture,
  signal: AbortSignal,
  show: Status,
) {
  signal.throwIfAborted();
  show("Finding the outline…");
  const { width, height } = photo;
  const image = canvas(width, height, true),
    small = canvas(320, 320, true);
  image.putImageData(photo as ImageData, 0, 0);
  small.fillStyle = "white";
  small.fillRect(0, 0, 320, 320);
  small.drawImage(image.canvas, 0, 0, 320, 320);
  const rgba = small.getImageData(0, 0, 320, 320);
  const mask = await predict(rgba.data, signal, show, true);
  signal.throwIfAborted();
  const alpha = small.createImageData(320, 320);
  let count = 0;
  for (let i = 0; i < mask.length; i++) {
    alpha.data[4 * i + 3] = mask[i];
    if (mask[i] > 128) count++;
  }
  if (count < mask.length * 0.025 || count > mask.length * 0.96) return;
  small.putImageData(alpha, 0, 0);
  image.clearRect(0, 0, width, height);
  image.drawImage(small.canvas, 0, 0, width, height);
  const result = image.getImageData(0, 0, width, height).data;
  const outline = new Uint8Array(width * height);
  for (let i = 0; i < outline.length; i++)
    outline[i] = Math.min(result[4 * i + 3], photo.data[4 * i + 3]);
  return outline;
}
export class GroupPhotoError extends Error {}

export async function analyze(
  src: string,
  signal: AbortSignal,
  show: Status,
): Promise<Scene> {
  show("Preparing photo…");
  const photo = await readPhoto(src);
  signal.throwIfAborted();
  let map: Uint8Array;
  if (src === sample || src === example) {
    // Only the two bundled examples ship with precomputed predictions.
    const res = await fetch(src.replace(".webp", "-labels.json"), { signal });
    if (!res.ok) throw Error("Couldn’t open this example.");
    map = unpack(await res.json());
  } else {
    const ctx = canvas(resolution, resolution, true);
    const { left, top, width, height } = fit(photo.width, photo.height);
    const source = canvas(photo.width, photo.height);
    source.putImageData(photo as ImageData, 0, 0);
    ctx.fillStyle = "#7b7368";
    ctx.fillRect(0, 0, resolution, resolution);
    ctx.drawImage(source.canvas, left, top, width, height);
    show("Loading clothing model…");
    map = await predict(
      ctx.getImageData(0, 0, resolution, resolution).data,
      signal,
      show,
    );
  }
  signal.throwIfAborted();
  if (clean(map, resolution) > 1)
    throw new GroupPhotoError(
      "More than one person is visible. Crop the photo around one person and try again.",
    );
  const scene = { src, photo, labels: refine(map, photo) };
  refineSeam(scene);
  return scene;
}
