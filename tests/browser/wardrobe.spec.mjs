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
  await photoControls(page);
  const chooser = page.waitForEvent("filechooser");
  await page.getByLabel("Choose photo", { exact: true }).tap();
  await (await chooser).setFiles("public/street.webp");
  await expect(page.locator(".foundRow")).toHaveCount(4, { timeout: 50000 });
  await expect(button(page, "Add 4 pieces")).toBeInViewport();
  await go(page, "Edit Light blue blouse");
  await page.getByLabel("Item name").fill("");
  await expect(button(page, "Done")).toBeDisabled();
  await go(page, "Cancel");
  await go(page, "Edit Light blue blouse");
  await expect(page.getByLabel("Item name")).toHaveValue("Light blue blouse");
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
  await go(page, "Single item");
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

test("a small phone shows what is missing and Escape returns keyboard focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  const opener = button(page, "Add item");
  await opener.press("Enter");
  await go(page, "Single item");
  await go(page, "Add to wardrobe");
  const alert = page.getByRole("alert");
  await expect(alert).toBeInViewport({ ratio: 1 });
  await expect(alert).toBeFocused();
  await page.getByLabel("Item name").fill("Silk top");
  await go(page, "Add to wardrobe");
  await expect(alert).toHaveText("Add a photo to save this item.");
  await expect(alert).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
});

test("canceling deletion keeps the edited draft until the user saves it", async ({
  page,
}) => {
  await page.goto("/");
  await go(page, "View Linen waistcoat");
  await go(page, "Edit");
  const brand = page.getByLabel("Brand", { exact: true });
  await brand.fill("Maya Linen");
  await go(page, "Delete item");
  await go(page, "Cancel");
  await expect(brand).toHaveValue("Maya Linen");
  await go(page, "Delete item");
  await page.keyboard.press("Escape");
  await expect(brand).toHaveValue("Maya Linen");
  await go(page, "Save changes");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await go(page, "View Linen waistcoat");
  await expect(page.getByRole("dialog")).toContainText("Maya Linen");
});

test("the fitting room only offers Shuffle when another piece fits a row", async ({
  page,
}) => {
  await page.goto("/");
  await expect(button(page, "Shuffle")).toBeEnabled();
  await go(page, "Wardrobe settings");
  await go(page, "Hide sample items");
  await expect(button(page, "Shuffle")).toBeDisabled();
  await go(page, "Add a bottom");
  await upload(page, "public/pieces/studio-4.webp");
  await page.getByLabel("Item name").fill("Silk skirt");
  await go(page, "Add to wardrobe");
  await expect(button(page, "View Silk skirt")).toBeVisible();
  await expect(button(page, "Shuffle")).toBeDisabled();
});

test("moving a worn scarf into the bag category replaces the previous bag", async ({
  page,
}) => {
  await page.goto("/");
  for (const category of ["Bag", "Scarf"]) {
    await go(page, "Add item");
    await go(page, "Single item");
    await upload(page, "public/pieces/studio-4.webp");
    await page.getByLabel("Item name").fill("My " + category);
    await page.getByLabel("Category").selectOption(category);
    await go(page, "Add to wardrobe");
    await expect(
      button(page, "Remove My " + category + " from look"),
    ).toBeVisible();
  }
  await go(page, "Wardrobe");
  await page.locator(".tile").filter({ hasText: "My Scarf" }).tap();
  await go(page, "Edit");
  await page.getByLabel("Category").selectOption("Bag");
  await page.getByLabel("Item name").fill("New bag");
  await go(page, "Save changes");
  await go(page, "Fitting room");
  await go(page, "Save outfit");
  await expect(button(page, "Outfit saved")).toBeVisible();
  await page.reload();
  await go(page, "Saved outfits");
  await expect(page.locator(".pairExtras img")).toHaveCount(1);
  await expect(page.locator(".pairExtras img")).toHaveAttribute(
    "alt",
    "New bag",
  );
});

test("changing a shop URL cannot save the previous purchase or mix its fields", async ({
  page,
}) => {
  const base = "https://shop.example/";
  await page.route("**/api/import", (route) => {
    const { url } = route.request().postDataJSON();
    if (url === base + "broken")
      return route.fulfill({ status: 422, body: "" });
    if (url.endsWith(".webp"))
      return route.fulfill({
        path: "public/pieces/studio-4.webp",
        contentType: "image/webp",
      });
    return route.fulfill({
      json: {
        name: url === base + "shirt" ? "White shirt" : "Silk skirt",
        brand: "Plum",
        color: "White",
        price: "89",
        currency: "USD",
        images: [url + ".webp"],
      },
    });
  });
  await page.goto("/");
  await go(page, "Add item");
  await go(page, "Product link");
  const load = async (path) => {
    await page.getByLabel("Product link", { exact: true }).fill(base + path);
    await go(page, "Import");
  };
  const name = page.getByLabel("Item name"),
    size = page.getByLabel("Size", { exact: true });
  await load("shirt");
  await expect(name).toHaveValue("White shirt");
  await size.fill("XS");
  await load("broken");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByAltText("Item preview")).toHaveCount(0);
  await expect(button(page, "Add to wardrobe")).toBeDisabled();
  await load("skirt.webp");
  await expect(page.getByAltText("Item preview")).toBeVisible();
  await expect(name).toHaveValue("");
  await expect(page.getByLabel("Price paid")).toHaveValue("");
  const category = page.getByLabel("Category");
  await expect(category).toHaveValue("");
  await name.fill("My skirt");
  await go(page, "Add to wardrobe");
  await expect(category).toBeFocused();
  await category.selectOption("Skirt");
  await expect(category).toHaveValue("Skirt");
  await load("shirt");
  await expect(name).toHaveValue("White shirt");
  await size.fill("XS");
  await load("skirt");
  await expect(name).toHaveValue("Silk skirt");
  await expect(size).toHaveValue("");
  await go(page, "Add to wardrobe");
  await expect(button(page, "View Silk skirt")).toBeVisible();
  await page.reload();
  expect((await stored(page)).items[0]).toMatchObject({
    name: "Silk skirt",
    category: "Skirt",
    size: "",
  });
});

test("a group photo opens crop, zooms to one person and saves only the inspected selections", async ({
  page,
}) => {
  await page.goto("/");
  await go(page, "Add item");
  await expect(button(page, "Outfit photo")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const pair = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 900;
    const ctx = canvas.getContext("2d");
    for (const [i, src] of ["/street.webp", "/portrait.webp"].entries()) {
      const image = new Image();
      image.src = src;
      await image.decode();
      ctx.drawImage(image, i * 600, 0, 600, 900);
    }
    return canvas.toDataURL().split(",")[1];
  });
  await upload(page, {
    name: "group.png",
    mimeType: "image/png",
    buffer: Buffer.from(pair, "base64"),
  });
  await expect(button(page, "Apply crop")).toBeEnabled({ timeout: 50000 });
  const frame = page.locator(".cropBox");
  const start = await frame.boundingBox();
  const x = start.x + start.width / 2,
    y = start.y + start.height / 2;
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...xs) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: xs.map((x, id) => ({ x, y, id })),
    });
  await touch("touchStart", x - 36, x + 36);
  await touch("touchMove", x - 58, x + 58);
  await touch("touchEnd");
  const zoom = page.getByLabel("Zoom", { exact: true });
  await expect
    .poll(async () => Number(await zoom.inputValue()))
    .toBeGreaterThan(1.3);
  await go(page, "Reset");
  await expect(zoom).toHaveValue("1");
  // Move the crop handle across rendered frames, as a finger would.
  await touch("touchStart", start.x + start.width);
  for (let step = 1; step <= 8; step++) {
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await touch("touchMove", x + (start.width / 2) * (1 - step / 8));
  }
  await touch("touchEnd");
  await expect
    .poll(async () => (await frame.boundingBox()).height)
    .toBeGreaterThan(start.height * 1.7);
  await session.detach();
  // The left half of the 1200 × 900 photo contains one person.
  const selection = await frame.boundingBox();
  expect(selection.width / selection.height).toBeCloseTo(2 / 3, 2);
  const apply = button(page, "Apply crop");
  await apply.scrollIntoViewIfNeeded();
  await expect(apply).toBeInViewport({ ratio: 0.96 });
  const activation = await apply.evaluateHandle((button) => {
    const events = [];
    for (const event of ["pointerdown", "pointerup", "pointercancel", "click"]) {
      button.addEventListener(event, () => events.push(event), { once: true });
    }
    return { button, events };
  });
  await apply.tap();
  await expect
    .poll(() => activation.evaluate(({ events }) => events))
    .toContain("click");
  await expect
    .poll(() => activation.evaluate(({ button }) => button.isConnected))
    .toBe(false);
  await expect(apply).toBeHidden();
  await expect(page.locator(".foundRow")).toHaveCount(4, { timeout: 45000 });
  await go(page, "Enlarge outfit photo");
  const large = page.locator(".photoPreview img");
  await expect(large).toBeVisible();
  expect(
    await large.evaluate((i) => [i.naturalWidth, i.naturalHeight]),
  ).toEqual([600, 900]);
  await go(page, "Close photo preview");
  await page.locator(".foundImage").first().tap();
  await expect(large).toHaveAttribute("alt", "Light blue blouse");
  await go(page, "Next piece");
  await expect(large).toHaveAttribute("alt", "Navy skirt");
  await go(page, "Next piece");
  await go(page, "Included");
  await go(page, "Done");
  await expect(button(page, "Select Camel bag")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.getByText("Black shoes", { exact: true }).tap();
  await go(page, "Included");
  await page.keyboard.press("Escape");
  await go(page, "Crop photo");
  await go(page, "Reset");
  await page.keyboard.press("Escape");
  await go(page, "Add 2 pieces");
  await expect(button(page, "Outfit saved")).toBeVisible();
  await page.reload();
  await go(page, "Saved outfits");
  await expect(page.locator(".pair img")).toHaveCount(2);
  const db = await stored(page);
  expect(db.items.slice(0, 2).map((i) => i.category)).toEqual([
    "Blouse",
    "Skirt",
  ]);
  expect(db.items).toHaveLength(18);
});

test("catalogue asks per photo, sends only the crop and keeps editable local alternatives", async ({
  page,
}) => {
  const sent = [];
  let fixture;
  await page.route("**/api/catalogue", async (route) => {
    const req = route.request();
    if (req.method() === "GET")
      return route.fulfill({ json: { enabled: true } });
    sent.push({
      bytes: req.postDataBuffer(),
      consent: req.headers()["x-endysa-consent"],
    });
    if (sent.length === 1)
      return route.fulfill({ status: 502, json: { error: "unavailable" } });
    return route.fulfill({
      json: { pieces: [{ category: "Shirt", webp: fixture }] },
    });
  });
  await page.goto("/");
  fixture = await page.evaluate(async () => {
    const img = new Image();
    img.src = "/pieces/studio-2.webp";
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width + 50;
    canvas.height = img.height + 50;
    canvas.getContext("2d").drawImage(img, 25, 25);
    return canvas.toDataURL("image/webp", 0.95).split(",")[1];
  });
  await go(page, "Add item");
  const pair = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 2400;
    c.height = 1800;
    for (const [i, src] of ["/street.webp", "/portrait.webp"].entries()) {
      const img = new Image();
      img.src = src;
      await img.decode();
      c.getContext("2d").drawImage(img, i * 1200, 0, 1200, 1800);
    }
    return c.toDataURL("image/jpeg", 0.94).split(",")[1];
  });
  await upload(page, [
    {
      name: "friends.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from(pair, "base64"),
    },
    {
      name: "solo.webp",
      mimeType: "image/webp",
      buffer: await (await page.request.get("/street.webp")).body(),
    },
  ]);
  await expect(button(page, "Apply crop")).toBeEnabled({ timeout: 45000 });
  const frame = await page.locator(".cropBox").boundingBox();
  await page.mouse.move(frame.x + frame.width, frame.y + frame.height / 2);
  await page.mouse.down();
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2, {
    steps: 4,
  });
  await page.mouse.up();
  await go(page, "Apply crop");
  const action = "Create catalogue pieces with AI";
  await expect(button(page, action)).toBeVisible({ timeout: 40000 });
  const dims = await page
    .locator(".sourcePreview img")
    .evaluate((img) => [img.naturalWidth, img.naturalHeight]);
  expect(dims[1]).toBe(1280);
  expect(Math.abs(dims[0] - 853)).toBeLessThan(6);
  await go(page, action);
  await go(page, "Keep local");
  expect(sent).toHaveLength(0);
  await go(page, action);
  await go(page, "Send crop");
  await expect(page.getByRole("alert")).toContainText("unavailable");
  await expect(page.locator(".foundRow")).toHaveCount(4);
  expect(sent[0].consent).toBe("this-photo");
  expect(
    await page.evaluate(async (b) => {
      const img = new Image();
      img.src = "data:image/jpeg;base64," + b;
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }, sent[0].bytes.toString("base64")),
  ).toEqual(dims);
  await go(page, action);
  await go(page, "Send crop");
  await expect(
    page.getByText("AI reconstruction", { exact: true }),
  ).toBeVisible();
  await page.locator(".foundRow .circle").first().tap();
  await page.getByLabel("Item name").fill("Test shirt");
  await go(page, "Refine cutout");
  await go(page, "Apply cutout");
  await go(page, "Done");
  await go(page, "Show local cutouts");
  await expect(page.locator(".foundRow")).toHaveCount(4);
  await go(page, "Show catalogue");
  await go(page, "Preview Test shirt");
  await go(page, "Done");
  await go(page, "Add 3 pieces and continue");
  await expect(button(page, action)).toBeVisible({ timeout: 40000 });
  await go(page, action);
  await expect(button(page, "Send photo")).toBeVisible();
  await go(page, "Keep local");
  expect(sent).toHaveLength(2);
  const db = await stored(page);
  expect(db.items[0]).toMatchObject({
    name: "Test shirt",
    reconstructed: true,
  });
  expect(db.items[0].photo.startsWith("data:image/webp")).toBe(true);
});
