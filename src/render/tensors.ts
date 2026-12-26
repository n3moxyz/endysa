export type RequestData = {
  photo: Float32Array<ArrayBuffer>;
  garment: Float32Array<ArrayBuffer>;
  category: 1 | 2 | 3;
  steps: number;
  guidance: number;
  seed: number;
};
export function schedule(steps: number) {
  const shift = Math.exp(-1.5);
  return Array.from(
    { length: steps + 1 },
    (_, i) => (shift * i) / (steps - i + shift * i),
  );
}
export function timing(t: number) {
  return Float32Array.from({ length: 256 }, (_, i) => {
    const x = t * 1000 * 10000 ** (-(i % 128) / 128);
    return i < 128 ? Math.cos(x) : Math.sin(x);
  });
}
export function noise(n: number, seed: number) {
  const dst = new Float32Array(n);
  const random = () =>
    ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) + 0.5) / 4294967296;
  for (let i = 0; i < n; i += 2) {
    const r = Math.sqrt(-2 * Math.log(random()));
    const a = random() * 2 * Math.PI;
    dst[i] = r * Math.cos(a);
    dst[i + 1] = r * Math.sin(a);
  }
  return dst;
}
export const patch = (width: number, x: number, y: number) =>
  Math.floor(y / 12) * (width / 12) + Math.floor(x / 12);
export function pack(
  image: Uint8ClampedArray,
  pose: Uint8ClampedArray | null,
  w: number,
  h: number,
) {
  const result = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const offset = patch(w, x, y) * 576 + (y % 12) * 12 + (x % 12);
      for (let c = 0; c < 3; c++)
        result[offset + 144 * c] = image[i + c] / 127.5 - 1;
      result[offset + 432] = (pose ? pose[i] : 0) / 127.5 - 1;
    }
  return result;
}
export function unpack(result: Float32Array, w: number, h: number) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const offset = patch(w, x, y) * 432 + (y % 12) * 12 + (x % 12);
      for (let c = 0; c < 3; c++)
        rgba[i + c] = (result[offset + 144 * c] + 1) * 127.5;
      rgba[i + 3] = 255;
    }
  return rgba;
}
