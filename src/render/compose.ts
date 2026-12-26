import { slot } from "../model";
import { canvas } from "../vision/scan";
import { drape, type Fabric } from "../vision/drape";
import { labels as L, type Scene, type Rect, soften } from "../vision/labels";
import { dressAspect, headEnd, measure, seamOverlap } from "../vision/fit";
import { drawPose } from "./pose";
import { pack, type RequestData } from "./tensors";

// Keep the native 2:3 framing with a smaller attention map for laptop GPUs.
export const width = 480,
  height = 720;

function contained(w: number, h: number): Rect {
  const k = Math.min(width / w, height / h);
  const W = Math.round(w * k),
    H = Math.round(h * k);
  return {
    left: Math.floor((width - W) / 2),
    top: Math.floor((height - H) / 2),
    width: W,
    height: H,
  };
}
export function inputs(scene: Scene, items: Fabric[]): RequestData {
  const source = canvas(scene.photo.width, scene.photo.height);
  source.putImageData(scene.photo as ImageData, 0, 0);
  const person = canvas(width, height, true);
  const box = contained(scene.photo.width, scene.photo.height);
  person.fillStyle = "black";
  person.fillRect(0, 0, width, height);
  person.drawImage(source.canvas, box.left, box.top, box.width, box.height);
  const target = canvas(width, height, true);
  target.fillStyle = "#fff";
  target.fillRect(0, 0, width, height);
  let category: 1 | 2 | 3 = 3;
  if (items.length === 1) {
    const { image, item } = items[0];
    const group = slot(item.category);
    category = group === "top" ? 1 : group === "bottom" ? 2 : 3;
    const ratio = image.width / image.height;
    const aspect =
      item.category === "Dress" ? dressAspect(ratio, item.name) : ratio;
    const h = 0.9 * Math.min(width / aspect, height),
      w = aspect * h;
    target.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  } else {
    const [{ image: top }, { image: bottom }] = items;
    const h1 = 0.34 * height,
      h2 = 0.65 * height;
    const w1 = Math.min(width * 0.89, (top.width * h1) / top.height);
    const w2 = Math.min(width * 0.94, (bottom.width * h2) / bottom.height);
    const overlap = items.every((p) => p.item.cutout)
      ? seamOverlap(items[0].pixels, items[1].pixels, h1, h2)
      : 0;
    target.drawImage(
      bottom,
      (width - w2) / 2,
      height * 0.326 - overlap,
      w2,
      h2 + overlap,
    );
    target.drawImage(top, (width - w1) / 2, height * 0.02, w1, h1);
  }
  // Anchor skirts and dresses to the fitted outline. The pose and the
  // unaffected areas of the portrait still come from the original photo.
  const dress = items[0].item.category === "Dress";
  if (
    dress ||
    items.some((p) => !p.item.sample && p.item.category === "Skirt")
  ) {
    drape(scene, source, items, {});
    person.globalAlpha = dress ? 0.87 : 0.7;
    person.drawImage(source.canvas, box.left, box.top, box.width, box.height);
  }
  return {
    photo: pack(
      person.getImageData(0, 0, width, height).data,
      drawPose(scene, width, height),
      width,
      height,
    ),
    garment: pack(
      target.getImageData(0, 0, width, height).data,
      null,
      width,
      height,
    ),
    category,
    steps: 14,
    guidance: 1.5,
    seed: 42,
  };
}

export function resizeResult(
  scene: Scene,
  pixels: Uint8ClampedArray<ArrayBuffer>,
) {
  const ctx = canvas(width, height);
  ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
  const w = scene.photo.width,
    h = scene.photo.height;
  const box = contained(w, h);
  const out = canvas(w, h, true);
  out.imageSmoothingQuality = "high";
  out.drawImage(
    ctx.canvas,
    box.left,
    box.top,
    box.width,
    box.height,
    0,
    0,
    w,
    h,
  );
  return out.getImageData(0, 0, w, h);
}
const clamp = (x: number) => Math.max(0, Math.min(1, x));
// Only blend the garment area. Keep the original head, including the entire face, at full resolution.
export function composite(scene: Scene, result: ImageData, items: Fabric[]) {
  const frame = measure(scene)!;
  const { shoulder, waist, ankle, waistX, shoulderWidth } = frame;
  const { photo, labels } = scene;
  const w = photo.width,
    h = photo.height;
  const torso = waist - shoulder;
  const legs = ankle - waist;
  // The face class includes the neck and sometimes the entire exposed neckline.
  // Feather the collar after the chin, not along a hard line across the shirt.
  const start = headEnd(scene);
  const top = items.find((c) => slot(c.item.category) === "top");
  const hasBottom = items.some((c) => slot(c.item.category) === "bottom");
  const upperOnly = top && !hasBottom;
  const lowerOnly = !top && hasBottom;
  const handLine = waist + 0.56 * torso;
  let mask = new Uint8Array(labels.length);
  for (let i = 0; i < labels.length; i++) {
    const y = Math.floor(i / w);
    const arm = labels[i] === L.armA || labels[i] === L.armB;
    if (
      (arm && (lowerOnly || y >= handLine)) ||
      labels[i] === L.hair ||
      labels[i] === L.bag ||
      labels[i] === L.hat
    )
      mask[i] = 255;
  }
  for (let n = 0; n < 3; n++) mask = soften(mask, w);
  for (let y = 0; y < h; y++) {
    const fadeIn = clamp(
      (y - (lowerOnly ? waist - 0.15 * torso : start)) /
        ((lowerOnly ? 0.105 : 0.057) * torso),
    );
    const fadeOut = upperOnly
      ? clamp((waist + 0.72 * torso - y) / (0.22 * torso))
      : clamp((ankle + 0.018 * legs - y) / (0.026 * legs));
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const edge = clamp(
        (shoulderWidth * 1.28 - Math.abs(x - waistX)) / (0.31 * shoulderWidth),
      );
      let mix = fadeIn * fadeOut * edge * (1 - mask[i] / 255);
      if (y <= start || labels[i] === L.glasses || labels[i] === L.hair)
        mix = 0;
      for (let c = i * 4; c < i * 4 + 3; c++)
        result.data[c] = photo.data[c] + (result.data[c] - photo.data[c]) * mix;
      result.data[i * 4 + 3] = photo.data[i * 4 + 3];
    }
  }
  return result;
}
