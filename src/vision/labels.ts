// SCHP ATR segmentation classes. Body classes are used only for placement and occlusion.
export const labels = {
  background: 0,
  hat: 1,
  hair: 2,
  glasses: 3,
  top: 4,
  skirt: 5,
  pants: 6,
  dress: 7,
  belt: 8,
  shoeA: 9,
  shoeB: 10,
  face: 11,
  legA: 12,
  legB: 13,
  armA: 14,
  armB: 15,
  bag: 16,
  scarf: 17,
} as const;
export const resolution = 512;
export type Picture = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};
export type Scene = {
  photo: Picture;
  labels: Uint8Array;
  src: string;
  origins?: Record<string, Rect>;
};
export type Rect = { left: number; top: number; width: number; height: number };
export function fit(w: number, h: number) {
  const scale = resolution / Math.max(w, h);
  const width = Math.max(1, Math.round(w * scale)),
    height = Math.max(1, Math.round(h * scale));
  return {
    left: Math.floor((resolution - width) / 2),
    top: Math.floor((resolution - height) / 2),
    width,
    height,
  };
}
export function unpack(runs: number[]) {
  const out = new Uint8Array(resolution ** 2);
  let pos = 0;
  for (let i = 0; i < runs.length; i += 2) {
    out.fill(runs[i], pos, pos + runs[i + 1]);
    pos += runs[i + 1];
  }
  if (pos !== out.length) throw Error("Could not read this example.");
  return out;
}
// Remove small disconnected predictions. Keep both shoes and legitimate breaks at hands and bags.
export function clean(map: Uint8Array, w: number) {
  const queue = new Uint32Array(map.length);
  const seen = new Uint8Array(map.length);
  const faces: number[] = [];
  const parts: { start: number; end: number; label: number }[] = [];
  const largest = new Int32Array(18);
  let end = 0;
  for (let i = 0; i < map.length; i++) {
    if (seen[i] || !map[i]) continue;
    const label = map[i],
      start = end;
    function visit(j: number) {
      if (!seen[j] && map[j] === label) {
        queue[end++] = j;
        seen[j] = 1;
      }
    }
    visit(i);
    for (let j = start; j < end; j++) {
      const k = queue[j];
      if (k % w) visit(k - 1);
      if (k % w < w - 1) visit(k + 1);
      if (k >= w) visit(k - w);
      if (k + w < map.length) visit(k + w);
    }
    largest[label] = Math.max(largest[label], end - start);
    if (label === labels.face && end - start > 100) faces.push(end - start);
    parts.push({ start, end, label });
  }
  for (const { start, end, label } of parts) {
    if (end - start < Math.max(12, largest[label] * 0.018)) {
      for (let j = start; j < end; j++) map[queue[j]] = 0;
    }
  }
  return faces.filter((x) => x > largest[labels.face] * 0.22).length;
}
// Snap boundaries towards the closest confident local color. This also removes the letterbox padding.
export function refine(map: Uint8Array, photo: Picture) {
  const { width: w, height: h, data: p } = photo;
  const frame = fit(w, h);
  const rough = new Uint8Array(w * h),
    out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const j =
      resolution * (frame.top + Math.floor(((y + 0.5) * frame.height) / h));
    for (let x = 0; x < w; x++)
      rough[y * w + x] =
        map[j + frame.left + Math.floor(((x + 0.5) * frame.width) / w)];
  }
  const r = Math.max(2, Math.round(Math.max(w, h) / 210));
  const dirs = [-1, 1, -w, w, 1 - w, -w - 1, w - 1, w + 1];
  const core = (i: number, d: number) =>
    rough[i] === rough[i - d] &&
    rough[i] === rough[i + d] &&
    rough[i] === rough[i - d * w] &&
    rough[i] === rough[i + d * w];
  out.set(rough);
  const pad = r * 4 + 2;
  for (let y = pad; y < h - pad; y++)
    for (let i = y * w + pad; i < (y + 1) * w - pad; i++) {
      if (core(i, r)) continue;
      let best = Infinity;
      for (const dir of dirs)
        for (let t = 1; t <= 3; t++) {
          const j = i + dir * t * r;
          if (!core(j, Math.max(1, r - 1))) continue;
          const dr = p[i * 4] - p[j * 4],
            dg = p[i * 4 + 1] - p[j * 4 + 1],
            db = p[i * 4 + 2] - p[j * 4 + 2];
          const diff =
            dr * dr +
            dg * dg +
            db * db +
            t * t * 85 +
            (rough[j] === rough[i] ? 0 : 170);
          if (diff < best) {
            best = diff;
            out[i] = rough[j];
          }
        }
      if (best > 12000) out[i] = rough[i];
    }
  return out;
}

export function bounds(
  mask: Uint8Array,
  w: number,
  threshold = 20,
): Rect | null {
  let left = w,
    top = mask.length / w,
    right = -1,
    bottom = -1;
  for (let i = 0; i < mask.length; i++)
    if (mask[i] >= threshold) {
      const x = i % w,
        y = Math.floor(i / w);
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  return right < left
    ? null
    : { left, top, width: right - left + 1, height: bottom - top + 1 };
}
export function soften(src: Uint8Array, w: number) {
  const out = src.slice();
  for (let i = w + 1; i < src.length - w - 1; i++) {
    if (i % w === 0 || i % w === w - 1) continue;
    out[i] =
      (4 * src[i] +
        2 * (src[i - w] + src[i + w] + src[i - 1] + src[i + 1]) +
        src[i - w - 1] +
        src[i - w + 1] +
        src[i + w - 1] +
        src[i + w + 1]) >>
      4;
  }
  return out;
}
