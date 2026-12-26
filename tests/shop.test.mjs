import assert from "node:assert/strict";
import test from "node:test";
import { loadPhotos } from "../src/shop.ts";

test("keeps photo order even when the first is slow and skips missing and duplicate images", async () => {
  const seen = [];
  await loadPhotos(
    ["front", "back", "missing", "front", "detail"],
    new AbortController().signal,
    (photo) => seen.push(photo.original),
    async (name) => {
      if (name === "front")
        await new Promise((resolve) => setTimeout(resolve, 5));
      if (name === "missing") throw Error();
      return { original: name, clean: "" };
    },
  );
  assert.deepEqual(seen, ["front", "back", "detail"]);
});
test("a cancelled import cannot replace a later photo selection", async () => {
  const c = new AbortController();
  const seen = [];
  await loadPhotos(
    ["old", "other"],
    c.signal,
    (photo) => seen.push(photo.original),
    async (original) => {
      c.abort();
      return { original, clean: "" };
    },
  );
  assert.deepEqual(seen, []);
});
test("an unavailable gallery offers an upload fallback", async () => {
  await assert.rejects(
    loadPhotos(
      ["broken"],
      new AbortController().signal,
      () => {},
      async () => {
        throw Error();
      },
    ),
    /choose a photo/,
  );
});
