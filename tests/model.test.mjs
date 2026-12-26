import test from "node:test";
import assert from "node:assert/strict";
import {
  clear,
  initial,
  matches,
  nextId,
  removeItem,
  slot,
  guessCategory,
} from "../src/model.ts";
import { cutout } from "../src/photos.ts";
import { publicURL, allowed, parseProduct } from "../import.mjs";
const items = initial.items;
test("white tops and skirts match separately, including stripes", () => {
  const tops = items.filter((i) =>
    matches(i, { ...clear, q: "  WhIte   Tops " }),
  );
  assert.deepEqual(
    tops.map((i) => i.name),
    ["Puff sleeve blouse", "Striped tee", "Ribbed tank"],
  );
  const skirts = items.filter((i) => matches(i, { ...clear, q: "skirts" }));
  assert.equal(skirts.length, 5);
  assert.ok(skirts.every((i) => slot(i.category) === "bottom"));
  assert.equal(nextId(skirts, skirts.at(-1).id, 1), skirts[0].id);
  assert.equal(nextId(tops, tops[0].id, -1), tops.at(-1).id);
  assert.equal(nextId(tops, "unrelated", 1), tops[0].id);
  assert.equal(guessCategory("Linen midi skirt"), "Skirt");
});
test("removing an item only drops affected outfits", () => {
  const kept = { top: items[1].id, bottom: items[3].id };
  const data = removeItem(
    { ...initial, looks: [kept, { ...kept, top: items[0].id }] },
    items[0].id,
  );
  assert.deepEqual(data.looks, [kept]);
  assert.equal(data.items.length, 15);
});
test("white cutout preserves enclosed white details", () => {
  const p = new Uint8ClampedArray(5 * 5 * 4).fill(255);
  for (const n of [6, 7, 8, 11, 13, 16, 17, 18]) p[n * 4] = 0;
  assert.deepEqual(cutout(p, 5, 5), { left: 1, top: 1, width: 3, height: 3 });
  assert.equal(p[3], 0);
  assert.equal(p[12 * 4 + 3], 255);
});
test("only standard public HTTPS origins qualify for imports", () => {
  for (const u of [
    "file:///tmp/x",
    "http://store.example/",
    "https://localhost",
    "https://127.0.0.1",
    "https://[::1]",
    "https://user@shop.example/",
    "https://shop.example:9090",
  ])
    assert.throws(() => publicURL(u));
  for (const ip of [
    "127.0.0.1",
    "10.0.0.1",
    "192.168.1.1",
    "100.69.1.1",
    "169.254.169.254",
    "::1",
    "0.0.0.0",
  ])
    assert.equal(allowed(ip), false);
  assert.equal(allowed("1.1.1.1"), true);
});
test("extracts retailer product data, normalizes, deduplicates and rejects unsuitable images", () => {
  const product = {
    "@type": "Product",
    name: "Puff blouse",
    brand: { name: "Studio" },
    image: [
      "/a.jpg",
      "/a.jpg",
      "file:///b.png",
      { url: "//shop.example/b.jpg" },
    ],
    offers: [{ price: 45, priceCurrency: "SGD" }],
  };
  const markup =
    '<script type="application/ld+json">' +
    JSON.stringify({ "@graph": [product] }) +
    "</script>";
  assert.deepEqual(parseProduct(markup, "https://shop.example/p"), {
    images: ["https://shop.example/a.jpg", "https://shop.example/b.jpg"],
    brand: "Studio",
    name: "Puff blouse",
    color: "",
    price: "45",
    currency: "SGD",
  });
  const fallback = parseProduct(
    '<meta property="og:image" content="/x.webp"><meta property="og:title" content="Skirt &amp; belt">',
    "https://shop.example",
  );
  assert.equal(fallback.name, "Skirt & belt");
  assert.deepEqual(fallback.images, ["https://shop.example/x.webp"]);
});
