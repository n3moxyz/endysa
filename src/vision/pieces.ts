import { type Category, type Item, slot } from "../model.ts";
import {
  labels as L,
  bounds,
  soften,
  type Picture,
  type Scene,
} from "./labels.ts";
import { trim } from "./edges.ts";
import { measure } from "./fit.ts";

const pieces = [
  [L.top, "Blouse"],
  [L.skirt, "Skirt"],
  [L.pants, "Pants"],
  [L.dress, "Dress"],
  [L.bag, "Bag"],
  [L.shoeA, "Shoes"],
  [L.belt, "Belt"],
  [L.scarf, "Scarf"],
  [L.hat, "Hat"],
] as const;

export type PieceDraft = {
  image?: Picture;
  item: Item;
  mask: Uint8Array;
  selected: boolean;
};

export function colorName(r: number, g: number, b: number) {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  const light = (max + min) / 2;
  if (light < 72 && b - r >= 10 && b - g >= 7 && r - g < 5) return "Navy";
  // A small channel spread can still represent saturated fabric in shade.
  const saturated = d >= 12 && d >= max * 0.32;
  if (!saturated && ((light < 65 && d < 16) || (light < 40 && d < 20)))
    return "Black";
  if (light > 213 && d < 18) return "White";
  if (d < 11) return light > 150 ? "Gray" : light < 92 ? "Charcoal" : "Gray";
  const hue =
    (360 +
      60 *
        (max === r
          ? (g - b) / d
          : max === g
            ? 2 + (b - r) / d
            : 4 + (r - g) / d)) %
    360;
  if (hue >= 184 && hue < 255) {
    if (light < 80) return "Navy";
    if (d < 20 && light < 160) return "Gray";
    return light > 158 ? "Light blue" : "Blue";
  }
  if (hue >= 155 && hue < 184) return "Teal";
  if (hue >= 70 && hue < 155) return light > 165 ? "Sage" : "Green";
  if (hue >= 255 && hue < 322) return light > 163 ? "Lilac" : "Purple";
  if (hue < 13 || hue >= 322)
    return light < 90
      ? "Burgundy"
      : light > 155 || (hue < 350 && hue >= 322)
        ? "Pink"
        : "Red";
  if (light > 201) return "Ivory";
  if (d < 42 || (d < 73 && light > 148)) return light < 135 ? "Taupe" : "Beige";
  if (hue >= 42) return light < 125 ? "Olive" : "Yellow";
  if (light < 104) return "Brown";
  return d < 107 ? "Camel" : "Orange";
}
export function dominantColor(photo: Picture, mask: Uint8Array) {
  // Medians reject bright reflections, shadows and small intrusions.
  const hist = [
    new Uint32Array(256),
    new Uint32Array(256),
    new Uint32Array(256),
  ];
  let count = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < 200) continue;
    count++;
    for (let c = 0; c < 3; c++) hist[c][photo.data[i * 4 + c]]++;
  }
  if (!count) return "";
  const mid = hist.map((channel) => {
    let n = 0;
    for (let i = 0; i < 256; i++) if ((n += channel[i]) >= count / 2) return i;
    return 0;
  });
  return colorName(mid[0], mid[1], mid[2]);
}

export function garmentMask(scene: Scene, label: number) {
  const { labels, photo } = scene;
  const alpha = new Uint8Array(labels.length);
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] === label || (label === L.shoeA && labels[i] === L.shoeB))
      alpha[i] = photo.data[i * 4 + 3];
  }
  const fine =
    label === L.belt ||
    label === L.scarf ||
    label === L.bag ||
    label === L.shoeA;
  const radius = Math.round(
    Math.max(photo.width, photo.height) / (fine ? 660 : 300),
  );
  return soften(trim(alpha, photo.width, radius), photo.width);
}

function productLabels(scene: Scene, category: Category) {
  if (slot(category) !== "bottom") return scene;
  const label = category === "Skirt" ? L.skirt : L.pants;
  const {
    photo: { data, width },
  } = scene;
  const labels = scene.labels.map((p) =>
    p === L.pants || p === L.skirt ? label : p,
  );
  // The slit in a skirt can read as a second top. Bridge only matching fabric
  // enclosed by this garment on both sides. Never fill skin or background.
  for (let row = 0; row < labels.length; row += width) {
    for (let i = row + 1; i < row + width - 1; i++) {
      if (labels[i] !== L.top || labels[i - 1] !== label) continue;
      let end = i + 1;
      while (end < row + width && labels[end] === L.top) end++;
      if (end < row + width && labels[end] === label) {
        for (let p = i; p < end; p++) {
          let diff = 0;
          for (let c = 0; c < 3; c++)
            diff += Math.abs(
              data[4 * p + c] - (data[4 * (i - 1) + c] + data[4 * end + c]) / 2,
            );
          if (diff < 87) labels[p] = label;
        }
      }
      i = end;
    }
  }
  return { ...scene, labels };
}

// A light studio backdrop sometimes remains between a hand and the skirt.
// Only retract a thin edge if it matches the immediately adjacent backdrop
// and leads to visibly different fabric. Leave white items and prints alone.
export function trimBackdrop(photo: Picture, mask: Uint8Array, color: string) {
  if (!color || ["White", "Ivory", "Gray"].includes(color)) return;
  const { width: w, height: h, data } = photo;
  const range = Math.ceil(0.025 * Math.max(w, h));
  for (let y = 0; y < h; y++)
    for (const step of [1, -1]) {
      let x = step === 1 ? 0 : w - 1;
      const inside = () => x >= 0 && x < w;
      const index = () => y * w + x;
      while (inside() && mask[index()] < 24) x += step;
      if (!inside() || x < 3 || x >= w - 3) continue;
      const bg = (index() - 3 * step) * 4;
      const r = data[bg],
        g = data[bg + 1],
        b = data[bg + 2];
      if (Math.min(r, g, b) < 215 || Math.max(r, g, b) - Math.min(r, g, b) > 17)
        continue;
      const difference = () => {
        const p = index() * 4;
        return Math.max(
          Math.abs(data[p] - r),
          Math.abs(data[p + 1] - g),
          Math.abs(data[p + 2] - b),
        );
      };
      const start = x;
      while (
        inside() &&
        Math.abs(x - start) < range &&
        mask[index()] &&
        difference() < 18
      )
        x += step;
      if (!inside() || x === start || mask[index()] < 128 || difference() < 31)
        continue;
      for (let col = start; col !== x; col += step) mask[y * w + col] = 0;
      mask[index()] = Math.min(190, mask[index()]);
    }
}

export function suggest(source: Scene, product?: Category) {
  const scene = product ? productLabels(source, product) : source;
  const { photo, labels } = scene;
  const counts = new Uint32Array(18);
  for (const label of labels) counts[label]++;
  counts[L.shoeA] += counts[L.shoeB];
  const subject = labels.length - counts[0];
  const result: { mask: Uint8Array; category: Category; color: string }[] = [];
  const person =
    counts[L.face] +
    counts[L.hair] +
    counts[L.armA] +
    counts[L.armB] +
    counts[L.legA] +
    counts[L.legB];
  // Don't treat random objects on an empty background as clothes.
  if (subject < 0.018 * labels.length || person < 0.012 * subject)
    return result;
  for (const [label, base] of pieces) {
    const accessory = slot(base) === "extra";
    if (
      counts[label] <
      Math.max(labels.length * 0.0007, subject * (accessory ? 0.005 : 0.026))
    )
      continue;
    const mask = garmentMask(scene, label);
    const rect = bounds(mask, photo.width, 128);
    if (!rect || Math.min(rect.width, rect.height) < 10) continue;
    let category: Category = base;
    const color = dominantColor(photo, mask);
    if (product && !accessory) trimBackdrop(photo, mask, color);
    if (
      label === L.pants &&
      counts[L.legA] + counts[L.legB] > counts[label] * 0.42 &&
      rect.height < rect.width * 1.35
    )
      category = "Shorts";
    if (product && slot(product) === slot(base) && slot(base) !== "extra")
      category = product;
    else if (label === L.top) {
      const center = rect.left + Math.floor(rect.width / 2);
      let neck = 0;
      while (
        neck < rect.height &&
        mask[(rect.top + neck) * photo.width + center] < 128
      )
        neck++;
      if (rect.height < rect.width * 0.94 && neck < rect.height * 0.13)
        category = "T-shirt";
      const frame = measure(scene);
      if (
        frame &&
        rect.width < frame.shoulderWidth * 0.87 &&
        neck > rect.height * 0.16
      )
        category = "Tank";
    }
    result.push({ mask, category, color });
  }
  return result;
}

export function titleFor(category: Category, color: string) {
  const name = category === "T-shirt" ? category : category.toLowerCase();
  return color ? color + " " + name : category;
}

export function newItem(category: Category, color: string): Item {
  return {
    id: crypto.randomUUID(),
    name: titleFor(category, color),
    category,
    color,
    brand: "",
    price: "",
    currency: "SGD",
    size: "",
    photo: "",
    cutout: true,
  };
}
export function cropPixels(photo: Picture, mask: Uint8Array): Picture {
  const rect = bounds(mask, photo.width, 12);
  if (!rect || rect.width < 4 || rect.height < 4)
    throw Error("Keep some of the garment before saving.");
  const { width, height, left, top } = rect;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (top + y) * photo.width + left + x;
      const j = (y * width + x) * 4;
      const alpha = Math.min(mask[i], photo.data[4 * i + 3]);
      if (alpha < 12) continue;
      data[j] = photo.data[4 * i];
      data[j + 1] = photo.data[4 * i + 1];
      data[j + 2] = photo.data[4 * i + 2];
      data[j + 3] = alpha;
    }
  return { width, height, data };
}
