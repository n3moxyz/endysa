import {
  labels as L,
  type Scene,
  type Picture,
  type Rect,
  bounds,
} from "./labels.ts";
import { type Category, slot } from "../model.ts";

export type Adjust = { x: number; y: number; width: number; height: number };
export const neutral: Adjust = { x: 0, y: 0, width: 100, height: 100 };
export type Frame = {
  shoulder: number;
  waist: number;
  ankle: number;
  chestX: number;
  waistX: number;
  footX: number;
  waistWidth: number;
  shoulderWidth: number;
  estimatedWaist: boolean;
};

const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(n, hi));
const middle = (ns: number[], fallback: number) => {
  if (!ns.length) return fallback;
  ns.sort((a, b) => a - b);
  return ns[Math.floor(ns.length / 2)];
};
export function extent(scene: Scene, classes: number[]) {
  const inside = new Uint8Array(18);
  for (const label of classes) inside[label] = 255;
  return bounds(
    scene.labels.map((v) => inside[v]),
    scene.photo.width,
  );
}

function line(scene: Scene, y: number, classes: number[]) {
  const w = scene.photo.width;
  let left = w,
    right = -1;
  for (let x = 0, k = Math.round(y) * w; x < w; x++)
    if (classes.includes(scene.labels[k + x])) {
      left = Math.min(left, x);
      right = x;
    }
  return left > right
    ? null
    : { center: (left + right) / 2, width: right - left + 1 };
}
function band(scene: Scene, from: number, to: number, classes: number[]) {
  const rows = [];
  for (let y = Math.round(from); y <= to; y++) {
    const row = line(scene, y, classes);
    if (row) rows.push(row);
  }
  return {
    center: middle(
      rows.map((r) => r.center),
      0,
    ),
    width: middle(
      rows.map((r) => r.width),
      0,
    ),
  };
}

const frames = new WeakMap<Scene, Frame | null>();
export function measure(scene: Scene): Frame | null {
  if (!frames.has(scene)) frames.set(scene, locate(scene));
  return frames.get(scene) ?? null;
}
// Estimate garment anchors from a single, upright, front-facing person.
function locate(scene: Scene): Frame | null {
  const face = extent(scene, [L.face]);
  const upper = extent(scene, [L.top, L.dress]);
  const lower = extent(scene, [L.skirt, L.pants]);
  if (
    !upper ||
    !face ||
    upper.height < 20 ||
    face.width < 8 ||
    face.top > upper.top + upper.height * 0.25
  )
    return null;
  // In waist-down catalog crops the model sometimes calls a strip of shirt a face.
  // Only estimate body proportions when the head is actually above the clothes.
  if (
    face.height < face.width * 0.75 ||
    (face.top === 0 && upper.top < face.height * 0.35)
  )
    return null;
  const single = extent(scene, [L.dress]);
  const shoe = extent(scene, [L.shoeA, L.shoeB]);
  const leg = extent(scene, [L.legA, L.legB]);
  const shoulder = Math.max(upper.top, face.top + face.height * 0.54);
  let waist = upper.top + upper.height;
  if (single && single.height > upper.height * 0.75) {
    waist = shoulder + Math.min(single.height * 0.56, face.height * 1.55);
  } else if (lower) {
    const seams = [];
    const w = scene.photo.width;
    for (let x = 0; x < w; x++)
      for (
        let y = lower.top;
        y <= Math.min(scene.photo.height - 1, upper.top + upper.height + 10);
        y++
      ) {
        const p = scene.labels[y * w + x];
        if (p === L.skirt || p === L.pants) {
          seams.push(y);
          break;
        }
      }
    waist = middle(seams, lower.top);
  }
  let estimatedWaist = false;
  if (shoe) {
    const span = shoe.top - shoulder;
    // With low-contrast separates the predicted seam can jump to the bust or hips.
    if (waist - shoulder < 0.237 * span || waist - shoulder > 0.384 * span) {
      estimatedWaist = true;
      waist = shoulder + 0.274 * span;
    }
  }
  const torso = waist - shoulder;
  if (torso < 20) return null;
  const chest = band(scene, shoulder + torso * 0.14, shoulder + torso * 0.37, [
    L.top,
    L.dress,
  ]);
  const seam = band(scene, waist - torso * 0.025, waist + torso * 0.045, [
    L.top,
    L.skirt,
    L.pants,
    L.dress,
    L.belt,
  ]);
  if (!chest.width || !seam.width) return null;
  const outline = band(
    scene,
    shoulder + torso * 0.15,
    shoulder + torso * 0.31,
    [L.top, L.dress, L.armA, L.armB],
  );
  const shoulderWidth = clamp(
    Math.max(chest.width, Math.min(outline.width, torso * 1.26)),
    0.8 * torso,
    1.52 * torso,
  );
  const waistWidth = clamp(seam.width, 0.57 * torso, 0.98 * torso);
  const ankle =
    shoe?.top ??
    (leg
      ? leg.top + leg.height
      : lower
        ? lower.top + lower.height
        : waist + torso * 2.6);
  if (ankle - waist < 0.6 * torso) return null;
  const foot = band(scene, ankle - torso * 0.23, ankle, [
    L.pants,
    L.skirt,
    L.dress,
    L.legA,
    L.legB,
  ]);
  return {
    shoulder,
    waist,
    ankle,
    chestX: chest.center,
    waistX: seam.center,
    footX: clamp(
      foot.center || seam.center,
      seam.center - waistWidth * 0.28,
      seam.center + waistWidth * 0.28,
    ),
    waistWidth,
    shoulderWidth,
    estimatedWaist,
  };
}

// When similar fabrics blend into one another, look for the actual horizontal waistband.
// Never convert a body, hair or background pixel to clothing.
export function refineSeam(scene: Scene) {
  const f = measure(scene);
  if (
    !f?.estimatedWaist ||
    !extent(scene, [L.pants]) ||
    extent(scene, [L.dress])
  )
    return;
  const {
    labels,
    photo: { width: w, height: h, data },
  } = scene;
  const { waist, waistWidth, waistX } = f;
  const distance = waist - f.shoulder;
  const first = Math.max(0, Math.floor(waistX - 0.3 * waistWidth)),
    last = Math.min(w, Math.ceil(waistX + 0.3 * waistWidth));
  const dy = Math.max(1, Math.round(distance * 0.015));
  const clothing = (i: number) => labels[i] === L.top || labels[i] === L.pants;
  let best = -Infinity,
    edge = Math.round(waist);
  for (
    let y = Math.round(waist - 0.115 * distance);
    y < waist + 0.115 * distance;
    y++
  ) {
    let strength = 0,
      valid = 0;
    for (let x = first; x < last; x++) {
      const a = (y - dy) * w + x,
        b = (y + dy) * w + x;
      if (!clothing(a) || !clothing(b)) continue;
      valid++;
      let diff = 0;
      for (let c = 0; c < 3; c++)
        diff += Math.abs(data[4 * a + c] - data[4 * b + c]);
      strength += Math.min(54, diff);
    }
    if (valid < (last - first) * 0.8) continue;
    const score = strength / valid - (30 * Math.abs(y - waist)) / distance;
    if (score > best) {
      best = score;
      edge = y;
    }
  }
  if (best < 3) return;
  for (
    let y = Math.floor(waist - 0.66 * distance);
    y < Math.min(h, waist + 0.45 * distance);
    y++
  ) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (clothing(i)) labels[i] = y < edge ? L.top : L.pants;
    }
  }
  frames.delete(scene);
}

function span(p: Picture, fraction: number) {
  const offset =
    Math.min(Math.floor(fraction * p.height), p.height - 1) * p.width;
  let left = p.width,
    right = 0;
  for (let x = 0; x < p.width; x++)
    if (p.data[(offset + x) * 4 + 3] > 96) {
      left = Math.min(left, x);
      right = x;
    }
  return Math.max(1, right - left + 1);
}
export function longSleeves(garment: Picture, category: Category) {
  return (
    category === "Shirt" ||
    (category === "Knit" && span(garment, 0.75) > 0.84 * garment.width)
  );
}

// Rolled cuffs in outfit photos can sit slightly below the center hem.
// Keep them visible instead of clipping the sleeve at the upper arm.
export function elbowSleeves(garment: Picture, category: Category) {
  if (category !== "Blouse") return false;
  const row = Math.floor(garment.height * 0.94) * garment.width;
  const waist = row + Math.floor(garment.width * 0.5);
  return (
    garment.data[waist * 4 + 3] < 96 &&
    span(garment, 0.86) > 0.84 * garment.width
  );
}

// Align the center hem, not the sleeve tips. An open strip of the white
// input canvas between two cutouts can be misread as a white belt.
export function seamOverlap(
  top: Picture,
  bottom: Picture,
  topHeight: number,
  bottomHeight: number,
) {
  function gap({ data, width, height }: Picture, reverse: boolean) {
    const empty = [0.36, 0.43, 0.5, 0.57, 0.64].map((fraction) => {
      const x = Math.floor(fraction * width);
      let count = 0;
      while (count < height) {
        const y = reverse ? height - count - 1 : count;
        if (data[(y * width + x) * 4 + 3] > 128) break;
        count++;
      }
      return count / height;
    });
    return middle(empty, 0);
  }
  const missing =
    topHeight * gap(top, true) + bottomHeight * gap(bottom, false);
  // The initial layout overlaps by 10% of the top height. Retain 4%
  // where the fabrics meet, but don't close a deliberate long opening.
  return clamp(missing - topHeight * 0.06, 0, topHeight * 0.22);
}

// Fractions of the waist-to-ankle span, shared by both previews.
export function hemLength(name: string) {
  return /\b(?:maxi|full[- ]length|ankle[- ]length)\b/i.test(name)
    ? 0.98
    : /\bmidaxi\b/i.test(name)
      ? 0.88
      : /\bmidi\b/i.test(name)
        ? 0.74
        : /\bknee[- ]length\b/i.test(name)
          ? 0.52
          : /\bmini\b/i.test(name)
            ? 0.36
            : undefined;
}
// A wide A-line midi flat lay can look like a short dress to the renderer.
// Limit the ratio of width to length when the item has a stated hem length.
export function dressAspect(aspect: number, name: string) {
  const hem = hemLength(name);
  if (hem === undefined) return aspect;
  return Math.min(aspect, Math.round(138 / (1 + 2.52 * hem)) / 100);
}
export function placement(
  frame: Frame,
  garment: Picture,
  category: Category,
  adjust = neutral,
  origin?: Rect,
  name = "",
) {
  const {
    chestX,
    waistX,
    footX,
    waistWidth: w,
    shoulder,
    waist,
    ankle,
    shoulderWidth,
  } = frame;
  const torso = waist - shoulder,
    leg = ankle - waist;
  const group = slot(category);
  const namedHem = hemLength(name);
  let width: number, height: number, y: number, center: number, drift: number;
  if (origin) {
    ({ width, height } = origin);
    center = origin.left + width / 2;
    drift = 0;
    y = origin.top;
  } else if (group === "bottom") {
    const waistband = middle(
      [0.02, 0.04, 0.06, 0.08].map((t) => span(garment, t)),
      garment.width,
    );
    width = w * clamp(garment.width / waistband, 1.22, 3.2) * 1.05;
    y = waist - torso * 0.035;
    const length = (w * garment.height) / waistband;
    height =
      leg *
      (category === "Shorts"
        ? clamp(length / leg, 0.24, 0.5)
        : category === "Skirt"
          ? (namedHem ?? clamp(length / leg + 0.04, 0.34, 1))
          : 1.055);
    center = waistX;
    drift = footX - waistX;
  } else if (group === "dress") {
    width = clamp(
      (shoulderWidth * garment.width) / span(garment, 0.12),
      w * 1.3,
      w * 3.6,
    );
    height = namedHem
      ? torso + namedHem * leg
      : clamp(
          (garment.height * width) / garment.width,
          torso + 0.32 * leg,
          torso + leg,
        );
    center = chestX;
    drift = footX - chestX;
    y = shoulder - torso * (/\bsleeves?\b/i.test(name) ? 0.143 : 0.045);
  } else {
    const sleeveless = category === "Tank" || category === "Vest";
    const long = longSleeves(garment, category);
    const rolled = elbowSleeves(garment, category);
    width =
      category === "Tank"
        ? Math.max(w * 1.12, shoulderWidth * 0.77)
        : sleeveless
          ? Math.max(w * 1.38, shoulderWidth * 0.94)
          : long
            ? Math.max(shoulderWidth * 1.18, w * 1.62)
            : Math.max(w * 1.36, shoulderWidth * (rolled ? 1.21 : 1.11));
    height =
      torso * (long ? 1.68 : rolled ? 1.17 : category === "Vest" ? 1.15 : 1.1);
    center = chestX;
    drift = waistX - chestX;
    y =
      shoulder -
      torso *
        (rolled
          ? 0.138
          : long
            ? 0.11
            : category === "Knit"
              ? 0.095
              : category === "Tank"
                ? 0.004
                : 0.044);
  }
  return {
    width: (width * adjust.width) / 100,
    height: (height * adjust.height) / 100,
    y: y + (adjust.y * torso) / 100,
    center: center + (adjust.x * w) / 100,
    drift,
  };
}

export function protectedPixel(label: number) {
  return (
    label === L.face ||
    label === L.glasses ||
    label === L.hair ||
    label === L.hat
  );
}
// The segmentation model groups the neck with the face. Keep the face and
// upper neck from the original even when a collar overlaps them.
export function headEnd(scene: Scene) {
  const { shoulder, waist } = measure(scene)!;
  const head = extent(scene, [L.face])!;
  const torso = waist - shoulder;
  return Math.ceil(
    Math.max(shoulder - 0.15 * torso, head.top + 0.82 * (shoulder - head.top)),
  );
}
export function preserve(
  scene: Scene,
  render: Uint8ClampedArray,
  sleeveEnd = 0,
  neck = Infinity,
) {
  const { labels, photo } = scene;
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i];
    if (
      (Number.isFinite(neck) && i < neck * photo.width) ||
      (protectedPixel(label) && (label !== L.face || i < neck * photo.width)) ||
      label === L.bag ||
      ((label === L.armA || label === L.armB) && i >= sleeveEnd * photo.width)
    ) {
      const j = i * 4;
      render[j] = photo.data[j];
      render[j + 1] = photo.data[j + 1];
      render[j + 2] = photo.data[j + 2];
      render[j + 3] = photo.data[j + 3];
    }
  }
}
