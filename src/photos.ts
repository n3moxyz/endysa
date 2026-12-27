import type { Box } from "./crop-geometry";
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
export async function localPhoto(blob: Blob, forItem = false, region?: Box) {
  const limit = forItem ? 1000 : 1280;
  if (blob.size > 20 * 1024 * 1024) throw Error("Choose an image under 20 MB.");
  if (blob.type.includes("svg"))
    throw Error("Choose a JPEG, PNG or WebP photo.");
  let image: HTMLImageElement | ImageBitmap = new Image();
  const url = URL.createObjectURL(blob);
  try {
    image.src = url;
    await image.decode();
  } catch {
    if (
      !(blob instanceof File) ||
      !(/image\/(heic|heif)/i.test(blob.type) || /\.hei[cf]$/i.test(blob.name))
    )
      throw Error("Could not read this photo. Try JPEG, PNG, HEIC or WebP.");
    try {
      const { heicTo } = await import("heic-to/csp");
      image = await heicTo({ blob, type: "bitmap" });
    } catch {
      throw Error("Couldn’t open this HEIC photo. Try a JPEG copy.");
    }
  } finally {
    URL.revokeObjectURL(url);
  }
  const canvas = document.createElement("canvas");
  // Crop from the original file before bounding the scan resolution.
  const { x, y, width, height } = region ?? { x: 0, y: 0, width: 1, height: 1 };
  const sw = width * image.width,
    sh = height * image.height;
  const k = Math.min(1, limit / Math.max(sw, sh));
  const w = (canvas.width = Math.max(1, Math.round(sw * k))),
    h = (canvas.height = Math.max(1, Math.round(sh * k)));
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, x * image.width, y * image.height, sw, sh, 0, 0, w, h);
  if ("close" in image) image.close();
  // Portraits and outfit sources are transient. Avoid lossy recompression of
  // the face before analysis, comparison or a downloadable mirror preview.
  return {
    original: forItem
      ? canvas.toDataURL("image/webp", 0.94)
      : canvas.toDataURL("image/png"),
    ctx,
    canvas,
    w,
    h,
  };
}
export async function prepare(blob: Blob) {
  const { original, ctx, canvas, w, h } = await localPhoto(blob, true);
  const pixels = ctx.getImageData(0, 0, w, h);
  try {
    const rect = cutout(pixels.data, w, h);
    let removed = 0;
    for (let i = 3; i < pixels.data.length; i += 4)
      if (pixels.data[i] < 20) removed++;
    if (removed < w * h * 0.035) return { original, clean: "" };
    canvas.width = rect.width;
    canvas.height = rect.height;
    ctx.putImageData(pixels, -rect.left, -rect.top);
    return { original, clean: canvas.toDataURL("image/webp", 0.9) };
  } catch {
    return { original, clean: "" };
  }
}
