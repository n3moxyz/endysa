import { test } from "node:test";
import assert from "node:assert/strict";
import { project, resize, reframe, zoom } from "../src/crop-geometry.ts";

const full = { x: 0, y: 0, width: 1200, height: 900 };
test("framing the person on the left enlarges that selection without changing its proportions", () => {
  const stage = { width: 390, height: 584 };
  const { scale } = project(full, stage);
  const left = resize(full, full, "e", -600, 0, scale);
  assert.deepEqual(left, { ...full, width: 600 });
  assert.equal(project(left, stage).scale, 2 * scale);
  assert.deepEqual(resize(left, full, "e", 600, 0, 2 * scale), full);
});
test("corner drags keep the opposite corner anchored, including at the photo limits", () => {
  const box = { x: 100, y: 50, width: 900, height: 800 };
  const smaller = resize(box, full, "nw", 200, 130, 1);
  assert.deepEqual(smaller, { x: 300, y: 180, width: 700, height: 670 });
  const tiny = resize(smaller, full, "se", -4000, -2000, 1);
  assert.ok(tiny.width > 0 && tiny.height > 0);
  assert.deepEqual(resize(full, full, "se", 1000, 1000, 1), full);
});
test("pinch preserves the point under both fingers and pan stops at photo edges", () => {
  const focus = { x: 400, y: 360 };
  const close = reframe(full, full, focus, focus, 2);
  assert.deepEqual(close, { x: 200, y: 180, width: 600, height: 450 });
  assert.equal(zoom(close, full), 2);
  assert.deepEqual(reframe(close, full, focus, { x: 0, y: 0 }, 1), {
    ...close,
    x: 600,
    y: 450,
  });
  assert.deepEqual(reframe(close, full, focus, focus, 0.1), full);
  assert.equal(zoom(reframe(full, full, focus, focus, 100), full), 10);
});
