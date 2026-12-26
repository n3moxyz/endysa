import { type Item } from "../model";
import { cutout } from "../photos";
import { type Picture, type Scene, bounds } from "./labels";
import {
  elbowSleeves,
  headEnd,
  longSleeves,
  measure,
  placement,
  preserve,
  type Adjust,
} from "./fit";
import { canvas, readPhoto } from "./scan";
import { cropPixels } from "./pieces";
import { skirtPreview, dressPreview, lowerSleeves } from "./silhouette";

export type Settings = Record<string, Adjust>;
export type Fabric = {
  image: HTMLCanvasElement;
  pixels: Picture;
  item: Item;
  original?: HTMLCanvasElement;
};
// The flat lays show the lining behind the neck. These anchors follow the
// opening on each sample, leaving the actual wardrobe image untouched.
const necklines: Record<string, [number, number, number]> = {
  "/pieces/studio-0.webp": [0.18, 0.335, 0.86],
  "/pieces/studio-2.webp": [0.105, 0.22, 0.2],
  "/pieces/studio-8.webp": [0.23, 0.2, 0.62],
  "/pieces/studio-9.webp": [0.126, 0.065, 1],
  "/pieces/studio-3.webp": [0.2, 0.043, 0.85],
  "/pieces/studio-1.webp": [0.13, 0.03, 0.95],
  "/pieces/studio-10.webp": [0.104, 0.185, 0.38],
};
const layers = new WeakMap<Fabric, HTMLCanvasElement>();
function overlay(fabric: Fabric) {
  const { image, item } = fabric;
  const opening = item.sample && necklines[item.photo];
  if (!opening) return image;
  const cached = layers.get(fabric);
  if (cached) return cached;
  const [half, depth, round] = opening;
  const { width, height } = image;
  const ctx = canvas(width, height);
  ctx.drawImage(image, 0, 0);
  ctx.globalCompositeOperation = "destination-out";
  ctx.scale(width, height);
  ctx.beginPath();
  ctx.moveTo(0.5 - half, 0);
  ctx.quadraticCurveTo(0.5 - half * round, depth * round, 0.5, depth);
  ctx.quadraticCurveTo(0.5 + half * round, depth * round, 0.5 + half, 0);
  ctx.closePath();
  ctx.fill();
  layers.set(fabric, ctx.canvas);
  return ctx.canvas;
}
export async function fabric(item: Item): Promise<Fabric | null> {
  const photo = await readPhoto(item.photo, 1024);
  const { data, width, height } = photo;
  const alpha = new Uint8Array(width * height);
  let clear = 0;
  function inspect() {
    clear = 0;
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = data[4 * i + 3];
      if (alpha[i] < 32) clear++;
    }
  }
  inspect();
  if (!item.cutout && clear < alpha.length * 0.025) {
    try {
      cutout(data, width, height);
      inspect();
    } catch {
      return null;
    }
    if (clear < alpha.length * 0.06) return null;
  }
  if (!bounds(alpha, width, 128)) return null;
  const pixels = cropPixels(photo, alpha);
  const ctx = canvas(pixels.width, pixels.height);
  const image = ctx.createImageData(pixels.width, pixels.height);
  image.data.set(pixels.data);
  ctx.putImageData(image, 0, 0);
  let simulated =
    item.cutout &&
    (item.category === "Skirt"
      ? skirtPreview(pixels)
      : item.category === "Dress"
        ? dressPreview(pixels)
        : undefined);
  if (item.category === "Dress" && /\bsleeves?\b/i.test(item.name)) {
    simulated =
      lowerSleeves({ ...pixels, data: simulated || pixels.data }) ?? simulated;
  }
  if (simulated) {
    const preview = canvas(pixels.width, pixels.height);
    image.data.set(simulated);
    preview.putImageData(image, 0, 0);
    return { image: preview.canvas, pixels, item, original: ctx.canvas };
  }
  return { image: ctx.canvas, pixels, item };
}
export function drape(
  scene: Scene,
  ctx: CanvasRenderingContext2D,
  items: Fabric[],
  settings: Settings,
) {
  const frame = measure(scene);
  const { photo } = scene;
  ctx.putImageData(photo as ImageData, 0, 0);
  if (!frame) return;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // A small shear follows the wearer's stance. Preserve the source fabric's alpha.
  let sleeveEnd = 0;
  for (const piece of items.slice().reverse()) {
    const { pixels, item } = piece;
    const image =
      scene.origins?.[item.id] && piece.original
        ? piece.original
        : overlay(piece);
    const place = placement(
      frame,
      pixels,
      item.category,
      settings[item.id],
      scene.origins?.[item.id],
      item.name,
    );
    ctx.save();
    ctx.transform(
      1,
      0,
      place.drift / place.height,
      1,
      place.center - place.width / 2,
      place.y,
    );
    if (longSleeves(pixels, item.category) && !scene.origins?.[item.id]) {
      // Angle the sleeves in toward the wrists and allow the cloth to cover the forearms.
      sleeveEnd = Math.min(
        frame.waist + 0.63 * (frame.waist - frame.shoulder),
        place.y + place.height,
      );
      const h = Math.round(place.height);
      const warp = canvas(Math.ceil(place.width * 1.4), h);
      const margin = (warp.canvas.width - place.width) / 2;
      for (let y = 0; y < h; y++) {
        const t = y / h;
        const w = place.width * (1 + 0.22 * Math.max(0, 1 - (t - 0.2) * 2));
        warp.drawImage(
          image,
          0,
          t * image.height,
          image.width,
          image.height / h,
          margin + (place.width - w) / 2,
          y,
          w,
          1,
        );
      }
      ctx.drawImage(warp.canvas, -margin, 0);
    } else if (
      !scene.origins?.[item.id] &&
      item.category === "Dress" &&
      /\bsleeves?\b/i.test(item.name)
    ) {
      sleeveEnd =
        frame.shoulder +
        (frame.waist - frame.shoulder) *
          (/\blong[- ]sleeves?\b/i.test(item.name) ? 1.5 : 0.6);
      ctx.drawImage(image, 0, 0, place.width, place.height);
    } else if (
      !scene.origins?.[item.id] &&
      ["Blouse", "Knit", "T-shirt"].includes(item.category)
    ) {
      sleeveEnd =
        place.y +
        place.height * (elbowSleeves(pixels, item.category) ? 1 : 0.55);
      ctx.drawImage(image, 0, 0, place.width, place.height);
    } else ctx.drawImage(image, 0, 0, place.width, place.height);
    ctx.restore();
  }
  const result = ctx.getImageData(0, 0, photo.width, photo.height);
  preserve(scene, result.data, sleeveEnd, headEnd(scene));
  ctx.putImageData(result, 0, 0);
}
