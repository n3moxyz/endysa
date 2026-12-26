import type { Picture } from "./labels.ts";

// A hand or bag can leave a notch in a photographed skirt. For the mirror only,
// borrow fabric from the opposite side of the same row across a short, sudden
// indentation. Do not fill an internal slit, change the hem or edit the cutout.
export function skirtPreview({ width: w, height: h, data }: Picture) {
  if (w < 40 || h < 50) return;
  const first = Math.ceil(h * 0.06),
    last = Math.floor(h * 0.9);
  const sides = [new Int32Array(h), new Int32Array(h)];
  const differences: number[] = [];
  for (let y = first; y < last; y++) {
    const opaque = (x: number) => data[4 * (y * w + x) + 3] > 127;
    // Ignore a few disconnected pixels at a cuff or fingertip.
    const run = Math.max(3, Math.round(w * 0.115));
    let l = 0,
      r = 0;
    const solid = (x: number, direction: number) => {
      for (let p = 0; p < run; p++)
        if (!opaque(x + direction * p)) return false;
      return true;
    };
    while (l <= w - run && !solid(l, 1)) l++;
    while (r <= w - run && !solid(w - r - 1, -1)) r++;
    if (l + r > w * 0.7) return;
    sides[0][y] = l;
    sides[1][y] = r;
    differences.push(l - r);
  }
  differences.sort((a, b) => a - b);
  const offset = differences[Math.floor(differences.length / 2)];
  if (Math.abs(offset) > 0.2 * w) return;
  const epsilon = Math.max(2, w * 0.012);
  const delta = Math.max(1, Math.round(h * 0.022));
  let out: Uint8ClampedArray | undefined;
  for (const side of [0, 1]) {
    const edge = sides[side],
      opposite = sides[1 - side];
    const estimate = (y: number) =>
      Math.max(0, opposite[y] + (side ? -offset : offset));
    for (let y = first; y < last;) {
      if (edge[y] - estimate(y) < epsilon) {
        y++;
        continue;
      }
      const start = y;
      let step = 0,
        depth = 0;
      while (y < last && edge[y] - estimate(y) >= epsilon) {
        depth = Math.max(depth, edge[y] - estimate(y));
        step = Math.max(
          step,
          Math.abs(edge[y] - edge[Math.max(first, y - delta)]),
          Math.abs(edge[y] - edge[Math.min(last - 1, y + delta)]),
        );
        y++;
      }
      if (
        start === first ||
        y === last ||
        y - start < h * 0.025 ||
        y - start > h * 0.38 ||
        step < w * 0.05 ||
        depth < w * 0.065 ||
        depth > w * 0.3
      )
        continue;
      out ??= data.slice();
      // Continue the texture just past an abrupt break. Fade into the
      // existing fabric so a bag's shadow doesn't become a horizontal seam.
      const fade = Math.max(2, Math.floor(h * 0.058));
      const tail = edge[y - 1] - estimate(y - 1);
      for (let row = start; row < Math.min(last, y + fade); row++) {
        const limit = estimate(row);
        const reach = row < y ? edge[row] : limit + tail;
        const rowMix = Math.max(0, (row - y) / fade);
        const at = (x: number) => 4 * (row * w + (side ? w - 1 - x : x));
        // Avoid mirroring any thin fringe of the old background or cutout.
        const blend = Math.max(4, Math.round(w * 0.045));
        for (let x = limit; x < reach + blend; x++) {
          const src = at(w - 1 - opposite[row] - x + limit - 2);
          const dest = at(x);
          if (data[src + 3] < 128 || (row >= y && data[dest + 3] < 128))
            continue;
          const mix = Math.max(rowMix, (x - reach) / blend);
          for (let c = 0; c < 4; c++)
            out[dest + c] = Math.round(
              data[src + c] * (1 - mix) + data[dest + c] * mix,
            );
        }
      }
    }
  }
  return out;
}

// Fill a narrow break at a belt on a one-piece in the temporary preview.
// Only bridge columns where the fabric above and below has a similar color.
export function dressPreview({ width: w, height: h, data }: Picture) {
  if (w < 40 || h < 80) return;
  const first = Math.floor(0.15 * h),
    last = Math.ceil(h * 0.48);
  const coverage = new Float32Array(h);
  for (let y = first; y <= last; y++) {
    let n = 0;
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 128) n++;
    coverage[y] = n / w;
  }
  for (let y = first; y < last; y++) {
    if (coverage[y] > 0.04) continue;
    let top = y,
      bottom = y;
    while (top > first && coverage[top] < 0.4) top--;
    while (bottom < last && coverage[bottom] < 0.4) bottom++;
    if (top === first || bottom === last || bottom - top > 0.074 * h) continue;
    const pad = Math.max(2, Math.floor(0.012 * h));
    top -= pad;
    bottom += pad;
    const out = data.slice();
    let filled = 0;
    for (let x = 0; x < w; x++) {
      const start = (top * w + x) * 4,
        end = (bottom * w + x) * 4;
      if (data[start + 3] < 220 || data[end + 3] < 220) continue;
      let diff = 0;
      for (let c = 0; c < 3; c++)
        diff += Math.abs(data[start + c] - data[end + c]);
      if (diff > 170) continue;
      filled++;
      for (let row = top + 1; row < bottom; row++) {
        const i = (row * w + x) * 4;
        const t = (row - top) / (bottom - top);
        for (let c = 0; c < 4; c++)
          out[i + c] = data[start + c] * (1 - t) + data[end + c] * t;
      }
    }
    return filled > w * 0.3 ? out : undefined;
  }
}

// Flat lays sometimes show both sleeves pointing upwards. Follow the slope
// of the shoulders in the mirror, leaving the rest of the dress undisturbed.
export function lowerSleeves({ width: w, height: h, data }: Picture) {
  if (w < 60 || h < 100) return;
  const row = Math.floor(0.12 * h) * w;
  let left = 0,
    right = w - 1;
  while (left < right && data[(row + left) * 4 + 3] < 128) left++;
  while (right > left && data[(row + right) * 4 + 3] < 128) right--;
  const width = right - left + 1;
  if (width < w * 0.48) return;
  const center = (right + left) / 2;
  const start = (fraction: number) => {
    const x = Math.round(center + fraction * width);
    let y = 0;
    while (y < 0.12 * h && data[(y * w + x) * 4 + 3] < 128) y++;
    return y;
  };
  for (const sign of [-1, 1]) {
    const neck = start(sign * 0.22),
      cuff = start(sign * 0.43);
    if (neck > 0.075 * h || neck - cuff < 0.009 * h) return;
  }
  const out = data.slice();
  const extent = Math.floor(h * 0.3);
  for (let x = 0; x < w; x++) {
    const distance = Math.abs(x - center) / width;
    const drop =
      Math.min(0.077, 0.08 * Math.max(0, (distance - 0.21) / 0.29) ** 1.45) * h;
    for (let y = 0; y < extent; y++) {
      const sample = ((y - drop) * extent) / (extent - drop);
      const i = (y * w + x) * 4,
        src = (Math.floor(sample) * w + x) * 4;
      if (sample < 0) {
        out.fill(0, i, i + 4);
        continue;
      }
      const mix = sample - Math.floor(sample);
      for (let c = 0; c < 4; c++)
        out[i + c] = data[src + c] * (1 - mix) + data[src + 4 * w + c] * mix;
    }
  }
  return out;
}
