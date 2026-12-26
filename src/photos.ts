// Only erase near-uniform light pixels connected to an outer edge.
export function cutout(p: Uint8ClampedArray, w: number, h: number) {
  const seen = new Uint8Array(w * h),
    queue = new Int32Array(w * h);
  let end = 0;
  function visit(i: number) {
    if (seen[i]) return;
    seen[i] = 1;
    const j = i * 4;
    if (p[j + 3] < 20 || Math.min(p[j], p[j + 1], p[j + 2]) >= 242) {
      p[j + 3] = 0;
      queue[end++] = i;
    }
  }
  for (let i = 0; i < w; i++) {
    visit(i);
    visit(w * (h - 1) + i);
  }
  for (let i = 0; i < h; i++) {
    visit(i * w);
    visit(i * w + w - 1);
  }
  for (let n = 0; n < end; n++) {
    const i = queue[n];
    if (i % w) visit(i - 1);
    if (i % w < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < w * (h - 1)) visit(i + w);
  }
  let left = w,
    top = h,
    right = 0,
    bottom = 0;
  for (let i = 0; i < w * h; i++)
    if (p[i * 4 + 3] > 20) {
      const x = i % w,
        y = Math.floor(i / w);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  if (left >= right || top >= bottom)
    throw Error("Try keeping the original background.");
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}
export async function prepare(blob: Blob) {
  if (blob.size > 20 * 1024 * 1024) throw Error("Choose an image under 20 MB.");
  const image = new Image();
  const url = URL.createObjectURL(blob);
  try {
    image.src = url;
    await image.decode();
  } catch {
    throw Error("Could not read this photo. Try JPEG, PNG or WebP.");
  } finally {
    URL.revokeObjectURL(url);
  }
  const canvas = document.createElement("canvas");
  const k = Math.min(1, 1000 / Math.max(image.width, image.height));
  const w = (canvas.width = Math.max(1, Math.round(image.width * k))),
    h = (canvas.height = Math.max(1, Math.round(image.height * k)));
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0, w, h);
  const original = canvas.toDataURL("image/webp", 0.9);
  const pixels = ctx.getImageData(0, 0, w, h);
  try {
    const rect = cutout(pixels.data, w, h);
    canvas.width = rect.width;
    canvas.height = rect.height;
    ctx.putImageData(pixels, -rect.left, -rect.top);
    return { original, clean: canvas.toDataURL("image/webp", 0.9) };
  } catch {
    return { original, clean: "" };
  }
}
