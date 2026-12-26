// Open the binary silhouette before feathering. A small inward bias avoids a fringe of background pixels.
export function trim(mask: Uint8Array, width: number, r: number) {
  const height = mask.length / width;
  const stride = width + 1;
  const summed = new Uint32Array(stride * (height + 1));
  function pass(radius: number, erode: boolean) {
    for (let y = 0; y < height; y++) {
      let row = 0;
      for (let x = 0; x < width; x++) {
        const i = y * stride + x + 1;
        if (mask[y * width + x] > 100) row++;
        summed[i + stride] = summed[i] + row;
      }
    }
    for (let y = 0; y < height; y++) {
      const north = Math.max(y - radius, 0),
        south = Math.min(y + radius + 1, height);
      const a = north * stride,
        b = south * stride;
      for (let x = 0; x < width; x++) {
        const west = Math.max(x - radius, 0),
          east = Math.min(x + radius + 1, width);
        const count =
          summed[b + east] -
          summed[b + west] -
          summed[a + east] +
          summed[a + west];
        mask[y * width + x] = (
          erode ? count === (east - west) * (south - north) : count > 0
        )
          ? 255
          : 0;
      }
    }
  }
  if (r > 0) {
    pass(r, true);
    if (r > 1) pass(r - 1, false);
  }
  return mask;
}
