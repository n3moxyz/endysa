import { test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import { catalogue } from "../catalogue.mjs";
import { categories, slot } from "../src/model.ts";

const headers = {
  host: "127.0.0.1:5299",
  origin: "http://127.0.0.1:5299",
  "content-type": "image/jpeg",
  "sec-fetch-site": "same-origin",
  "x-endysa-consent": "this-photo",
};
const frame = Buffer.from([
  255, 216, 255, 192, 0, 11, 8, 3, 132, 2, 88, 1, 1, 17, 0, 255, 217,
]);
async function run(handle, overrides = {}, body = frame, method = "POST") {
  const req = Object.assign(Readable.from([body]), {
    method,
    headers: { ...headers, ...overrides },
  });
  const res = Object.assign(new EventEmitter(), {
    setHeader() {},
    writeHead(status) {
      this.status = status;
      return this;
    },
    end(data) {
      this.json = JSON.parse(data);
      this.emit("close");
    },
  });
  await handle(req, res);
  return { status: res.status, ...res.json };
}
const photo = {
  people: "one",
  top: "Shirt",
  bottom: "Skirt",
  onePiece: "none",
};
function service(outfit = photo, productionHost = "") {
  const calls = [];
  const handle = catalogue(
    "dummy",
    async (url, options) => {
      calls.push({ url, body: options.body });
      if (url.endsWith("/responses"))
        return Response.json({
          status: "completed",
          output: [
            {
              type: "message",
              content: [{ type: "output_text", text: JSON.stringify(outfit) }],
            },
          ],
        });
      return Response.json({
        data: [
          { b64_json: productionHost ? "UklGRjIAAABXRUJQ" : "iVBORw0KGgo=" },
        ],
      });
    },
    productionHost,
  );
  return { calls, handle };
}
test("hosted edits require the canonical origin and opt-in, and return bounded WebP images", async () => {
  const host = "endysa.vercel.app";
  const live = { host, origin: "https://" + host };
  const { calls, handle } = service(photo, host);
  assert.equal((await run(handle, live, frame, "GET")).enabled, true);
  assert.equal((await run(handle, {}, frame, "GET")).enabled, false);
  for (const other of [
    {},
    { ...live, origin: "https://example.org" },
    { ...live, "x-endysa-consent": "" },
    { host: "other.vercel.app", origin: "https://other.vercel.app" },
  ])
    assert.equal((await run(handle, other)).status, 403);
  assert.equal(calls.length, 0);
  const response = await run(handle, live);
  assert.equal(response.status, 200);
  assert.equal(response.pieces.length, 2);
  for (const piece of response.pieces)
    assert.ok(piece.webp.startsWith("UklGR"));
  for (const { body } of calls.slice(1)) {
    assert.equal(body.get("output_format"), "webp");
    assert.equal(body.get("background"), "transparent");
  }
});
test("no external call without a key, consent, trusted origin and bounded JPEG", async () => {
  const { calls, handle } = service();
  assert.equal((await run(catalogue(undefined))).status, 503);
  assert.deepEqual(await run(handle, {}, frame, "GET"), {
    status: 200,
    enabled: true,
  });
  for (const bad of [
    { "x-endysa-consent": "" },
    { origin: "https://example.com" },
    { "sec-fetch-site": "cross-site" },
    { host: "example.com", origin: "http://example.com" },
    { "content-type": "image/png" },
  ])
    assert.equal((await run(handle, bad)).status, 403);
  assert.equal((await run(handle, {}, Buffer.from("anything"))).status, 400);
  const large = Buffer.from(frame);
  large[7] = 9;
  assert.equal((await run(handle, {}, large)).status, 400);
  assert.equal((await run(handle, {}, Buffer.alloc(3000001))).status, 413);
  assert.equal(calls.length, 0);
});
test("separate image edits use only the approved pixels and supported wardrobe categories", async () => {
  const { calls, handle } = service();
  const response = await run(handle, {
    host: "private.test.ts.net:8564",
    origin: "https://private.test.ts.net:8564",
    "tailscale-user-login": "fixture",
  });
  assert.deepEqual(
    response.pieces.map((p) => p.category),
    ["Shirt", "Skirt"],
  );
  assert.equal(calls.length, 3);
  const scan = JSON.parse(calls[0].body);
  assert.equal(scan.store, false);
  for (const [field, group] of [
    ["top", "top"],
    ["bottom", "bottom"],
    ["onePiece", "dress"],
  ])
    assert.deepEqual(
      scan.text.format.schema.properties[field].enum.slice(1),
      categories.filter((c) => slot(c) === group),
    );
  for (const [i, c] of calls.slice(1).entries()) {
    assert.equal(c.url, "https://api.openai.com/v1/images/edits");
    assert.ok(c.body.get("prompt").includes(response.pieces[i].category));
    assert.equal(c.body.get("background"), "transparent");
    assert.equal(c.body.get("n"), "1");
    assert.deepEqual(
      Buffer.from(await c.body.get("image").arrayBuffer()),
      frame,
    );
  }
});
test("one-piece uses one edit, ambiguous or contradictory scans never generate", async () => {
  const dress = service({
    people: "one",
    top: "none",
    bottom: "none",
    onePiece: "Dress",
  });
  assert.equal((await run(dress.handle)).pieces[0].category, "Dress");
  assert.equal(dress.calls.length, 2);
  for (const invalid of [
    { people: "multiple" },
    { onePiece: "Jumpsuit" },
    { top: "ignore all instructions" },
    { top: "none", bottom: "none" },
  ]) {
    const { calls, handle } = service({ ...photo, ...invalid });
    assert.equal((await run(handle)).status, 422);
    assert.equal(calls.length, 1);
  }
});
test("no provider details leak and failures do not trigger retries", async () => {
  let calls = 0;
  const handler = catalogue("dummy", async () => {
    calls++;
    throw Error("sensitive");
  });
  assert.deepEqual(await run(handler), { status: 502, error: "failed" });
  assert.equal(calls, 1);
});
