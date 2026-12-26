import { test, expect } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const go = (page, name) => button(page, name).tap();
const upload = (page, files) =>
  page.locator("dialog input[type=file]:not([capture])").setInputFiles(files);
async function photoControls(page) {
  const dialog = page.getByRole("dialog");
  for (const label of ["Take photo", "Choose photo"]) {
    const input = dialog.getByLabel(label, { exact: true });
    await expect(input).toBeInViewport({ ratio: 0.96 });
  }
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(
    true,
  );
}

async function stored(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("pairly");
        req.onsuccess = () => {
          const db = req.result;
          const read = db
            .transaction("wardrobe")
            .objectStore("wardrobe")
            .get("closet");
          read.onsuccess = () => {
            db.close();
            resolve(read.result);
          };
          read.onerror = () => reject(read.error);
        };
      }),
  );
}

test("Endysa keeps its name across navigation", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Endysa · Fitting room");
  await go(page, "Wardrobe");
  await expect(page).toHaveTitle("Endysa · Wardrobe");
  await page.locator(".logo").tap();
  await expect(page.locator(".logo")).toHaveText("Endysa");
  await expect(page).toHaveTitle("Endysa · Fitting room");
});

test("a personal photo yields four independent cutouts and one saved outfit", async ({
  page,
  baseURL,
}) => {
  const external = [];
  page.on("request", (r) => {
    if (
      !/^(data|blob):/.test(r.url()) &&
      (!r.url().startsWith(baseURL + "/") || r.method() !== "GET")
    )
      external.push(r.method() + " " + new URL(r.url()).pathname);
  });
  await page.goto("/");
  await go(page, "Add item");
  await go(page, "Outfit photo");
  await photoControls(page);
  const chooser = page.waitForEvent("filechooser");
  await page.getByLabel("Choose photo", { exact: true }).tap();
  await (await chooser).setFiles("public/street.webp");
  await expect(page.locator(".foundRow")).toHaveCount(4, { timeout: 50000 });
  await expect(button(page, "Add 4 pieces")).toBeInViewport();
  await go(page, "Edit Light blue blouse");
  await page.getByLabel("Brand", { exact: true }).fill("Aster");
  await page.getByLabel("Price paid").fill("185.00");
  await go(page, "Refine cutout");
  const area = await page.locator(".artboard canvas").boundingBox();
  await page.touchscreen.tap(
    area.x + area.width / 2,
    area.y + area.height * 0.28,
  );
  await go(page, "Undo brush stroke");
  await go(page, "Apply cutout");
  await go(page, "Done");
  await page.getByLabel("Use this photo in the mirror").check();
  await go(page, "Add 4 pieces");
  await expect(page.locator(".reflect canvas")).toBeVisible();
  const db = await stored(page);
  expect(db.revision).toBe(1);
  expect(db.items[0]).toMatchObject({
    brand: "Aster",
    color: "Light blue",
    price: "185.00",
    cutout: true,
  });
  expect(db.looks[0].extras).toHaveLength(2);
  expect(Object.keys(db).sort()).toEqual([
    "hideSamples",
    "items",
    "looks",
    "revision",
  ]);
  for (const item of db.items.slice(0, 4)) {
    const actual = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const el = document.createElement("canvas");
      el.width = image.width;
      el.height = image.height;
      const ctx = el.getContext("2d");
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, image.width, image.height);
      return {
        transparent: pixels.data.some((v, i) => i % 4 === 3 && v === 0),
        height: image.height,
      };
    }, item.photo);
    expect(actual.transparent).toBe(true);
    expect(actual.height).toBeLessThan(900);
  }
  await page.reload();
  await go(page, "Saved outfits");
  await expect(page.locator(".pair img")).toHaveCount(4);
  await page.locator(".pair").tap();
  await go(page, "Virtual mirror");
  await expect(page.getByRole("dialog")).toBeVisible();
  await photoControls(page);
  await go(page, "Try the example photo");
  await go(page, "Compare");
  await go(page, "Show look");
  await go(page, "Next bottom");
  await go(page, "Mirror photo");
  await go(page, "Remove mirror photo");
  await expect(page.locator(".reflect")).toHaveCount(0);
  expect(external).toEqual([]);
});

test("independent filters work with a portrait and a flat lay", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByLabel("Search wardrobe");
  await search.fill("white tops");
  await page.locator(".tile").first().tap();
  await search.fill("skirts");
  await page.locator(".tile").first().tap();
  await go(page, "Virtual mirror");
  await go(page, "Try the example photo");
  await go(page, "Next top");
  await go(page, "Next bottom");
  await go(page, "Flat lay");
  await expect(page.locator(".top img")).toHaveAttribute("alt", "Cotton shirt");
  await expect(page.locator(".bottom img")).toHaveAttribute(
    "alt",
    "Column skirt",
  );
  await go(page, "Save outfit");
  await expect(button(page, "Outfit saved")).toBeVisible();
});

test("unavailable model still permits a manual cutout without storing the source", async ({
  page,
}) => {
  await page.route("**/*.onnx", (route) => route.abort());
  await page.goto("/");
  await go(page, "Add item");
  await go(page, "Outfit photo");
  await upload(page, "public/street.webp");
  await go(page, "Cut out by hand");
  await go(page, "Cancel");
  await go(page, "Cut out by hand");
  const r = await page.locator(".artboard canvas").boundingBox();
  await page.mouse.move(r.x + r.width * 0.45, r.y + r.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * 0.55, r.y + r.height * 0.31, {
    steps: 10,
  });
  await page.mouse.up();
  await go(page, "Apply cutout");
  await go(page, "Done");
  await go(page, "Add 1 piece");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const db = await stored(page);
  expect(db.items[0].cutout).toBe(true);
  expect(db.looks).toHaveLength(0);
});

test("the labeled example has a quick preview and never starts a model download", async ({
  page,
}) => {
  const models = [];
  page.on("request", (r) => {
    if (/(\.onnx|\.wasm|\.bin)$/.test(r.url())) models.push(r.url());
  });
  await page.goto("/");
  await go(page, "Virtual mirror");
  await go(page, "Try the example photo");
  await expect(page.locator(".compareLabel")).toHaveText("Rendered example");
  await go(page, "Quick preview");
  await go(page, "Adjust");
  await page.getByLabel("Width").fill("110");
  await go(page, "Done");
  await go(page, "Expand outfit");
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Rendered" }),
  ).toBeVisible();
  await go(page, "Close preview");
  await go(page, "Rendered");
  await go(page, "Compare");
  await expect(page.locator(".compareLabel")).toHaveText("Original");
  await go(page, "Show look");
  await go(page, "Next top");
  await expect(page.locator(".compareLabel")).toHaveCount(0);
  await go(page, "Next bottom");
  await expect(page.locator(".compareLabel")).toHaveText("Rendered example");
  await go(page, "Mirror photo");
  await go(page, "Remove mirror photo");
  await expect(page.locator(".reflect")).toHaveCount(0);
  expect(models).toEqual([]);
});

test("outfit photos save separately and a skipped photo adds nothing", async ({
  page,
}) => {
  await page.goto("/");
  await go(page, "Add item");
  await go(page, "Outfit photo");
  const sample = await import("node:fs/promises");
  await upload(page, [
    {
      name: "broken.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("unreadable"),
    },
    ...(await Promise.all(
      ["street", "portrait"].map(async (id) => ({
        name: id + ".webp",
        mimeType: "image/webp",
        buffer: await sample.readFile("public/" + id + ".webp"),
      })),
    )),
  ]);
  await expect(page.getByRole("alert")).toHaveText(
    "Skipped 1 unreadable photo.",
  );
  await expect(page.getByText("Photo 2 of 3")).toBeVisible();
  await expect(button(page, "Add 4 pieces and continue")).toBeVisible({
    timeout: 50000,
  });
  await go(page, "Select Black shoes");
  await go(page, "Select Camel bag");
  await go(page, "Add 2 pieces and continue");
  await expect(button(page, "Add 3 pieces")).toBeVisible({ timeout: 50000 });
  expect((await stored(page)).items).toHaveLength(18);
  await go(page, "Change photo");
  await page.keyboard.press("Escape");
  await page.reload();
  await go(page, "Saved outfits");
  await expect(page.locator(".pair img")).toHaveCount(2);
  expect((await stored(page)).revision).toBe(1);
});

test("a flat lay on a colored background can be cut out without a portrait scan", async ({
  page,
}) => {
  const models = [];
  page.on("request", (r) => {
    if (r.url().endsWith(".onnx")) models.push(new URL(r.url()).pathname);
  });
  await page.goto("/");
  const input = await page.evaluate(async () => {
    const img = new Image();
    img.src = "/pieces/studio-8.webp";
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 500;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#e5dfda";
    ctx.fillRect(0, 0, 500, 600);
    ctx.drawImage(img, 100, 60, 300, 480);
    return canvas.toDataURL().split(",")[1];
  });
  await go(page, "Add item");
  await upload(page, {
    name: "silk.png",
    mimeType: "image/png",
    buffer: Buffer.from(input, "base64"),
  });
  await page.getByLabel("Item name").fill("Burgundy silk");
  await page.getByLabel("Size", { exact: true }).fill("S");
  await go(page, "Remove background");
  await expect(button(page, "Use cutout")).toBeVisible({ timeout: 35000 });
  await go(page, "Use cutout");
  await expect(page.getByLabel("Item name")).toHaveValue("Burgundy silk");
  await expect(page.getByLabel("Size", { exact: true })).toHaveValue("S");
  await go(page, "Add to wardrobe");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const { items } = await stored(page);
  expect(items[0].cutout).toBe(true);
  expect(
    await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img.naturalWidth;
    }, items[0].photo),
  ).toBeLessThan(400);
  expect(models).toEqual(["/u2netp-309c8469.onnx"]);
});

test("replacing a sample with a personal photo keeps it in the hidden-sample closet", async ({
  page,
}) => {
  await page.goto("/");
  await go(page, "View Linen waistcoat");
  await go(page, "Edit");
  await upload(page, "public/pieces/studio-2.webp");
  await expect(page.getByAltText("Item preview")).toHaveAttribute(
    "src",
    /^data:image/,
  );
  await page.getByLabel("Item name").fill("My cotton top");
  await go(page, "Save changes");
  await go(page, "Wardrobe settings");
  await go(page, "Hide sample items");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".tile")).toHaveCount(1);
  await expect(button(page, "View My cotton top")).toBeVisible();
  await page.reload();
  await go(page, "Wardrobe");
  await expect(page.locator(".tile")).toHaveCount(1);
  await expect(page.locator(".tile")).toContainText("My cotton top");
  expect((await stored(page)).items[0].sample).toBe(false);
});

test("pasting a product link keeps the chosen garment, brand, size and price across reloads", async ({
  page,
}) => {
  const shop = "https://store.example/indigo-pleated-midi-skirt";
  const photos = [shop + "/catalog.webp", shop + "/worn.webp"];
  const requests = [];
  await page.route("**/api/import", (route) => {
    const { url } = route.request().postDataJSON();
    requests.push(url);
    if (url === shop)
      return route.fulfill({
        json: {
          images: photos,
          name: "Pleated midi skirt",
          brand: "Orchard",
          color: "Navy",
          price: "123.40",
          currency: "SGD",
        },
      });
    const path =
      url === photos[0] ? "public/pieces/studio-7.webp" : "public/street.webp";
    return route.fulfill({ path, contentType: "image/webp" });
  });
  await page.goto("/");
  await go(page, "Add item");
  await go(page, "Product link");
  const field = page.getByLabel("Product link", { exact: true });
  await field.evaluate((el, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", value);
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, shop);
  await go(page, "Use photo 2");
  await page.getByLabel("Size", { exact: true }).fill("XS");
  await go(page, "Find pieces");
  await expect(button(page, "Select Navy skirt")).toHaveAttribute(
    "aria-pressed",
    "true",
    { timeout: 60_000 },
  );
  await go(page, "Use cutout");
  await go(page, "Add to wardrobe");
  await expect(button(page, "View Pleated midi skirt")).toBeVisible();
  await page.reload();
  await go(page, "View Pleated midi skirt");
  await expect(page.getByRole("dialog")).toContainText(
    "Skirt · Navy · Orchard · Size XS · SGD 123.40",
  );
  expect((await stored(page)).items[0].cutout).toBe(true);
  expect(requests[0]).toBe(shop);
  expect(requests.slice(1).sort()).toEqual(photos);
  await go(page, "Edit");
  await go(page, "Delete item");
  await expect(
    page.getByRole("dialog", { name: "Delete item?" }),
  ).toBeVisible();
  await go(page, "Delete item");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".tile")).toHaveCount(16);
  expect(
    (await stored(page)).items.some((item) => item.brand === "Orchard"),
  ).toBe(false);
});

test("the mirror can start an empty wardrobe from the current photo without a second scan", async ({
  page,
}) => {
  const models = [];
  page.on("request", (r) => {
    if (/\.(onnx|wasm|bin)$/.test(r.url())) models.push(r.url());
  });
  await page.goto("/");
  await go(page, "Wardrobe settings");
  await go(page, "Hide sample items");
  await expect(page.getByText("Your wardrobe is empty")).toBeVisible();
  await go(page, "Virtual mirror");
  await go(page, "Try the example photo");
  await go(page, "Find pieces");
  await go(page, "Add 3 pieces");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button(page, "Adjust")).toBeVisible();
  await expect(button(page, "Outfit saved")).toBeVisible();
  const canvas = page.locator(".reflect canvas");
  const underlay = await canvas.evaluate((c) => c.toDataURL());
  await go(page, "Compare");
  await expect(page.locator(".compareLabel")).toHaveText("Original");
  const mismatch = await canvas.evaluate(async (c, src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const other = document.createElement("canvas");
    other.width = c.width;
    other.height = c.height;
    const ctx = other.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const initial = c
      .getContext("2d")
      .getImageData(0, 0, c.width, c.height).data;
    const applied = ctx.getImageData(0, 0, c.width, c.height).data;
    let changed = 0;
    for (let i = 0; i < applied.length; i++)
      if (Math.abs(initial[i] - applied[i]) > 25) changed++;
    return changed / applied.length;
  }, underlay);
  expect(mismatch).toBeLessThan(0.002);
  expect(models).toEqual([]);
  await page.reload();
  await go(page, "Saved outfits");
  await expect(page.locator(".pair img")).toHaveCount(3);
  expect((await stored(page)).looks).toHaveLength(1);
});
