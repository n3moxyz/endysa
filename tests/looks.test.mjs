import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assemble,
  blank,
  clear,
  complete,
  guessCategory,
  ids,
  initial,
  matches,
  removeItem,
  same,
  slot,
  visibleLook,
  wear,
} from "../src/model.ts";
import {
  bounds,
  clean,
  fit,
  labels,
  refine,
  unpack,
} from "../src/vision/labels.ts";
import {
  dressAspect,
  elbowSleeves,
  measure,
  placement,
  preserve,
  refineSeam,
  seamOverlap,
} from "../src/vision/fit.ts";
import {
  colorName,
  cropPixels,
  suggest,
  trimBackdrop,
} from "../src/vision/pieces.ts";
import {
  skirtPreview,
  dressPreview,
  lowerSleeves,
} from "../src/vision/silhouette.ts";
import {
  noise,
  pack,
  schedule,
  timing,
  unpack as pixels,
} from "../src/render/tensors.ts";

const [shirt, , , pants] = initial.items;
const dress = { ...shirt, id: "dress", category: "Dress" };
const bag = { ...shirt, id: "bag", category: "Bag" };
const bag2 = { ...bag, id: "bag2" };
const shoes = { ...shirt, id: "shoes", category: "Shoes" };
const items = [shirt, pants, dress, shoes, bag, bag2];

test("one-pieces replace separates and accessories toggle one per category", () => {
  const old = { top: shirt.id, bottom: pants.id };
  assert.ok(same(old, visibleLook(old, items)));
  assert.ok(!complete(blank));
  let look = assemble([shirt, pants, bag, shoes]);
  assert.deepEqual(ids(look), [shirt.id, pants.id, "bag", "shoes"]);
  assert.ok(same(look, { ...old, extras: ["shoes", "bag"] }));
  assert.ok(!same(look, old));
  look = wear(look, dress, items);
  assert.ok(complete(look));
  assert.deepEqual(ids(look), ["dress", "bag", "shoes"]);
  look = wear(look, bag2, items);
  assert.deepEqual(ids(look), ["dress", "shoes", "bag2"]);
  look = wear(look, bag2, items);
  assert.deepEqual(ids(look), ["dress", "shoes"]);
  const changed = visibleLook(wear(look, pants, items), items);
  assert.deepEqual(ids(changed), [shirt.id, pants.id, "shoes"]);
  assert.deepEqual(ids(visibleLook(changed, [dress])), ["dress"]);
  const db = { ...initial, items, looks: [look, old, changed] };
  assert.deepEqual(removeItem(db, "shoes").looks, [old]);
  assert.deepEqual(removeItem(db, "dress").looks, [old, changed]);
});

test("category filters recognize dresses, bags and shoes, with old shirt and skirt rules intact", () => {
  for (const [title, category] of [
    ["Linen shirt dress", "Dress"],
    ["Canvas tote", "Bag"],
    ["Black pumps & heels", "Shoes"],
    ["Linen shirt", "Shirt"],
    ["Pleated skirt", "Skirt"],
    ["Camel waistcoat", "Vest"],
  ]) {
    assert.equal(guessCategory(title), category);
  }
  assert.ok(matches(dress, { ...clear, q: "dresses" }));
  assert.equal(slot(shoes.category), "extra");
  assert.ok(matches(bag, { ...clear, q: "accessories" }));
});

test("letterbox alignment and both bundled masks produce real scene geometry", () => {
  assert.deepEqual(fit(800, 1200), {
    left: 85,
    top: 0,
    width: 341,
    height: 512,
  });
  assert.deepEqual(fit(1200, 800), {
    left: 0,
    top: 85,
    width: 512,
    height: 341,
  });
  for (const s of ["portrait", "street"]) {
    const map = unpack(
      JSON.parse(
        readFileSync(
          new URL("../public/" + s + "-labels.json", import.meta.url),
        ),
      ),
    );
    assert.equal(map.length, 512 * 512);
    assert.equal(clean(map, 512), 1);
    const photo = {
      width: 400,
      height: 600,
      data: new Uint8ClampedArray(400 * 600 * 4).fill(255),
    };
    const scene = { photo, labels: refine(map, photo) };
    const frame = measure(scene);
    assert.ok(frame.shoulder < frame.waist && frame.waist < frame.ankle);
    if (s === "portrait") {
      assert.equal(frame.estimatedWaist, true);
      for (let y = 0; y < 600; y++)
        for (let x = 0; x < 400; x++) {
          const i = 400 * y + x;
          photo.data.fill(y < 228 ? 28 : 15, 4 * i, 4 * i + 3);
        }
      const original = scene.labels.slice();
      refineSeam(scene);
      assert.ok(Math.abs(measure(scene).waist - 228) < 4);
      assert.ok(
        scene.labels.every(
          (v, i) =>
            original[i] === v ||
            [labels.pants, labels.top].includes(original[i]),
        ),
      );
    }
    assert.ok(frame.chestX > 160 && frame.chestX < 240);
    const drafts = suggest(scene);
    assert.deepEqual(
      drafts.map((d) => slot(d.category)),
      s === "street"
        ? ["top", "bottom", "extra", "extra"]
        : ["top", "bottom", "extra"],
    );
    for (const part of drafts) {
      const rect = bounds(part.mask, 400);
      assert.ok(rect.width > 5 && rect.height > 5);
      assert.ok(
        part.mask.every(
          (v, i) =>
            v < 128 ||
            ![labels.face, labels.hair, labels.armA, labels.armB].includes(
              scene.labels[i],
            ),
        ),
      );
    }
    const garment = cropPixels(photo, drafts[1].mask);
    const pos = placement(frame, garment, drafts[1].category);
    assert.ok(Math.abs(pos.y - frame.waist) < 10);
    assert.ok(pos.height > 0 && pos.width > 0);
    const render = new Uint8ClampedArray(photo.data.length).fill(7);
    preserve(scene, render);
    for (let i = 0; i < scene.labels.length; i++) {
      if (scene.labels[i] === labels.face)
        assert.equal(render[i * 4], photo.data[i * 4]);
      if (scene.labels[i] === labels.top) assert.equal(render[i * 4], 7);
    }
  }
});

test("crop strips hidden RGB and rejects empty masks", () => {
  const photo = {
    width: 6,
    height: 6,
    data: new Uint8ClampedArray(6 * 6 * 4).fill(255),
  };
  const alpha = new Uint8Array(36);
  assert.throws(() => cropPixels(photo, alpha));
  for (let y = 1; y < 5; y++)
    for (let x = 1; x < 5; x++) alpha[y * 6 + x] = 255;
  alpha[2 * 6 + 2] = 0;
  const piece = cropPixels(photo, alpha);
  assert.equal(piece.width, 4);
  assert.equal(piece.height, 4);
  assert.deepEqual([...piece.data.slice(20, 24)], [0, 0, 0, 0]);
  assert.equal(colorName(230, 233, 229), "White");
  assert.equal(colorName(33, 42, 73), "Navy");
  assert.equal(colorName(154, 183, 223), "Light blue");
});

test("shaded fabric keeps its hue without tinting neutral black clothes", () => {
  assert.equal(colorName(23, 38, 37), "Teal");
  assert.equal(colorName(30, 55, 49), "Teal");
  assert.equal(colorName(28, 43, 30), "Green");
  assert.equal(colorName(27, 26, 28), "Black");
  assert.equal(colorName(33, 32, 35), "Black");
});

test("two sizable separated faces are flagged and tiny regions removed", () => {
  const map = new Uint8Array(64 * 64);
  for (let y = 2; y < 16; y++)
    for (let x = 3; x < 15; x++) {
      map[y * 64 + x] = labels.face;
      map[y * 64 + x + 33] = labels.face;
    }
  map[2000] = labels.bag;
  assert.equal(clean(map, 64), 2);
  assert.equal(map[2000], 0);
});

test("WebGPU patch layout and sampler match the model conventions", () => {
  const w = 24,
    h = 24;
  const data = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) =>
    i % 4 === 3 ? 255 : (i * 13) % 256,
  );
  const x = pack(data, null, w, h),
    flat = new Float32Array(w * h * 3);
  for (let i = 0; i < 4; i++) {
    flat.set(x.subarray(i * 576, i * 576 + 432), i * 432);
    assert.ok(x.subarray(i * 576 + 432, (i + 1) * 576).every((p) => p === -1));
  }
  assert.deepEqual(pixels(flat, w, h), data);
  const t = schedule(18);
  assert.equal(t[0], 0);
  assert.equal(t.at(-1), 1);
  assert.ok(t.every((v, i) => !i || t[i - 1] < v));
  assert.ok(Math.abs(t[9] - 0.18242552) < 1e-6);
  assert.equal(timing(0)[0], 1);
  assert.equal(timing(0)[128], 0);
  assert.deepEqual(noise(32, 42), noise(32, 42));
});

test("a waist-down shop photo keeps the waistband and the shop's skirt category", () => {
  const width = 120,
    height = 180;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const map = new Uint8Array(width * height);
  const block = (from, to, left, right, kind, rgb = [19, 20, 34]) => {
    for (let y = from; y < to; y++)
      for (let x = left; x < right; x++) {
        const i = y * width + x;
        map[i] = kind;
        data.set(rgb, i * 4);
      }
  };
  block(0, 15, 30, 90, labels.top, [236, 236, 236]);
  block(0, 13, 40, 80, labels.face, [242, 242, 242]);
  block(15, 112, 30, 90, labels.pants);
  block(75, 112, 56, 64, labels.top);
  block(98, 112, 57, 63, labels.background, [245, 245, 245]);
  block(45, 59, 77, 90, labels.armA, [200, 140, 95]);
  block(112, 155, 39, 54, labels.legA);
  block(155, 176, 39, 54, labels.shoeA);
  const scene = { labels: map, photo: { width, height, data } };
  const original = map.slice();
  assert.equal(measure(scene), null);
  refineSeam(scene);
  const parts = suggest(scene, "Skirt");
  const skirt = parts.find((p) => p.category === "Skirt");
  assert.equal(skirt.color, "Navy");
  assert.ok(skirt.mask[16 * width + 60] > 128);
  assert.ok(skirt.mask[82 * width + 60] > 128);
  assert.equal(skirt.mask[102 * width + 60], 0);
  assert.equal(skirt.mask[50 * width + 80], 0);
  assert.deepEqual(map, original);
});

test("a simulated skirt edge leaves the stored cutout, slit and hem intact", () => {
  const width = 100,
    height = 200;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 2; y < height - 4; y++)
    for (let x = 10; x < 90; x++) {
      if (y > 125 && x > 47 && x < 53) continue;
      if (x < 26 && y > 62 && y < 105) continue;
      data.set([20, 22, 36, 255], (y * width + x) * 4);
    }
  const original = data.slice();
  const preview = skirtPreview({ width, height, data });
  const alpha = (x, y) => (y * width + x) * 4 + 3;
  assert.equal(preview[alpha(12, 80)], 255);
  assert.equal(preview[alpha(50, 149)], 0);
  assert.equal(preview[alpha(12, 199)], 0);
  assert.deepEqual(data, original);
  assert.equal(skirtPreview({ width, height, data: preview }), undefined);
});

test("dress preview keeps true cutouts and only bridges a narrow belt gap", () => {
  const width = 80,
    height = 180;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  data.fill(0, width * 50 * 4, width * 55 * 4);
  const dress = { width, height, data };
  assert.equal(dressPreview(dress)[width * 52 * 4 + 3], 255);
  assert.equal(data[width * 52 * 4 + 3], 0);
  data.fill(0, width * 48 * 4, width * 90 * 4);
  assert.equal(dressPreview(dress), undefined);
  const frame = {
    chestX: 100,
    waistX: 100,
    footX: 100,
    waistWidth: 100,
    shoulder: 30,
    waist: 160,
    ankle: 550,
    shoulderWidth: 142,
  };
  const midi = placement(
    frame,
    dress,
    "Dress",
    undefined,
    undefined,
    "Printed midi dress",
  );
  const mini = placement(
    frame,
    dress,
    "Dress",
    undefined,
    undefined,
    "Printed mini dress",
  );
  assert.ok(midi.height > mini.height + 100);
  assert.equal(dressAspect(0.84, "Cotton midi dress"), 0.48);
  assert.equal(dressAspect(0.31, "Column midi dress"), 0.31);
  assert.equal(dressAspect(0.84, "Summer dress"), 0.84);
  assert.ok(dressAspect(0.84, "Maxi dress") < dressAspect(0.84, "Mini dress"));
});

test("studio edge removal spares white items and internal prints", () => {
  const width = 200,
    height = 4;
  const photo = {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4).fill(245),
  };
  const mask = new Uint8Array(width * height);
  for (let x = 10; x < 190; x++) {
    mask[x] = 255;
    if (x >= 14 && x < 187 && x !== 108)
      photo.data.set([188, 151, 122, 255], x * 4);
  }
  trimBackdrop(photo, mask, "White");
  assert.equal(mask[10], 255);
  trimBackdrop(photo, mask, "Camel");
  assert.equal(mask[10], 0);
  assert.equal(mask[189], 0);
  assert.equal(mask[108], 255);
  assert.equal(mask[15], 255);
});
test("raised sleeves follow the shoulders without changing the hem or permanent cutout", () => {
  const width = 100,
    height = 200;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let x = 0; x < width; x++)
    for (let y = 0; y < 10 - Math.abs(x - 50) / 5; y++)
      data[(y * width + x) * 4 + 3] = 0;
  const before = data.slice(),
    out = lowerSleeves({ width, height, data });
  assert.ok(out);
  assert.equal(out[(width * 5 + 6) * 4 + 3], 0);
  assert.equal(out[(width * 18 + 6) * 4 + 3], 255);
  assert.deepEqual(
    out.subarray(4 * width * 60),
    before.subarray(4 * width * 60),
  );
  assert.deepEqual(data, before);
});

test("lower cuffs do not leave a white belt between garment cutouts", () => {
  const width = 100,
    height = 100;
  const top = {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4).fill(255),
  };
  const bottom = { ...top, data: top.data.slice() };
  assert.equal(seamOverlap(top, bottom, 200, 400), 0);
  assert.equal(elbowSleeves(top, "Blouse"), false);
  for (let y = 88; y < height; y++)
    for (let x = 25; x < 75; x++) top.data[(y * width + x) * 4 + 3] = 0;
  bottom.data.fill(0, 0, 4 * width * 2);
  assert.equal(seamOverlap(top, bottom, 200, 400), 20);
  assert.equal(elbowSleeves(top, "Blouse"), true);
  top.data.fill(0, 4 * width * 40);
  assert.equal(seamOverlap(top, bottom, 200, 400), 44);
});

test("a detected dress becomes one garment and a complete outfit without separates", () => {
  const width = 100,
    height = 180;
  const map = new Uint8Array(width * height);
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 8; y < 150; y++) {
    const radius = y < 30 ? 10 : 22;
    map.fill(
      y < 30 ? labels.face : labels.dress,
      y * width + 50 - radius,
      y * width + 50 + radius,
    );
  }
  const found = suggest({
    src: "",
    labels: map,
    photo: { width, height, data },
  });
  assert.deepEqual(
    found.map((p) => p.category),
    ["Dress"],
  );
  const look = assemble(found.map((p) => ({ ...dress, category: p.category })));
  assert.equal(complete(look), true);
  assert.deepEqual(ids(look), ["dress"]);
});
