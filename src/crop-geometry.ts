// The selection stays in source pixels. A resize only changes its projection.
export type Size = { width: number; height: number };
export type Box = Size & { x: number; y: number };
export type Point = { x: number; y: number };
export const clamp = (n: number, low: number, high: number) =>
  Math.max(low, Math.min(n, high));
export function project(box: Box, stage: Size) {
  const scale = Math.min(
    (stage.width - 48) / box.width,
    (stage.height - 48) / box.height,
  );
  return {
    scale,
    x: (stage.width - box.width * scale) / 2,
    y: (stage.height - box.height * scale) / 2,
  };
}
export function resize(
  box: Box,
  image: Size,
  edge: string,
  dx: number,
  dy: number,
  scale: number,
): Box {
  function axis(
    start: number,
    size: number,
    delta: number,
    limit: number,
    a: string,
    b: string,
  ) {
    const min = Math.min(size, Math.max(84 / scale, limit / 10));
    const end = start + size;
    const lo = edge.includes(a) ? clamp(start + delta, 0, end - min) : start;
    const hi = edge.includes(b) ? clamp(end + delta, start + min, limit) : end;
    return [lo, hi - lo];
  }
  const [x, width] = axis(box.x, box.width, dx, image.width, "w", "e");
  const [y, height] = axis(box.y, box.height, dy, image.height, "n", "s");
  return { x, y, width, height };
}
export function zoom(box: Box, image: Size) {
  return Math.min(image.width / box.width, image.height / box.height);
}
// Keep the same source pixel under the midpoint as two fingers move apart.
export function reframe(
  box: Box,
  image: Size,
  from: Point,
  to: Point,
  ratio: number,
): Box {
  const z = zoom(box, image);
  const k = z / clamp(z * ratio, 1, 10);
  const width = Math.min(image.width, box.width * k),
    height = Math.min(image.height, box.height * k);
  return {
    x: clamp(box.x + from.x - to.x * k, 0, image.width - width),
    y: clamp(box.y + from.y - to.y * k, 0, image.height - height),
    width,
    height,
  };
}
