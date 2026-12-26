import { test, expect } from "@playwright/test";

// Optional, resource-intensive test. Use only the two fictional input files.
// This intentionally bypasses both sets of precomputed example assets.
test("an outfit from a photo renders locally on a second uploaded portrait", async ({
  page,
  baseURL,
}, testInfo) => {
  test.setTimeout(900_000);
  const outside = [],
    errors = [],
    weights = new Set();
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("request", (req) => {
    if (/^(data|blob):/.test(req.url())) return;
    const url = new URL(req.url());
    if (!["GET", "HEAD"].includes(req.method()) || url.origin !== baseURL)
      outside.push(req.method() + " " + url.pathname);
    if (url.pathname.endsWith(".bin")) weights.add(url.pathname);
    if (/(-labels\.json|-look\.webp)$/.test(url.pathname))
      outside.push(url.pathname);
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const input = page.locator("dialog input[type=file]:not([capture])");
  await page.goto("/");
  await click("Add item");
  await click("Outfit photo");
  await input.setInputFiles("public/street.webp");
  await expect(button("Add 4 pieces")).toBeVisible({ timeout: 60_000 });
  await click("Add 4 pieces");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await click("Virtual mirror");
  await input.setInputFiles("public/portrait.webp");
  await expect(button("Render")).toBeVisible({ timeout: 60_000 });
  await click("Render");
  await expect(button("Render look")).toBeVisible();
  expect(weights.size).toBe(0);
  await click("Render look");
  await expect(page.locator("progress")).toBeVisible();
  await click("Next top");
  await expect(page.locator("progress")).toHaveCount(0);
  await click("Previous top");
  await expect(page.locator(".tile[aria-pressed=true]").first()).toContainText(
    "Light blue blouse",
  );
  await click("Render");
  await click("Render look");
  const result = page.locator(".compareLabel,.mirrorNote").first();
  await expect(result).toBeVisible({ timeout: 720_000 });
  expect(await result.innerText()).toBe("AI preview");
  expect(weights.size).toBeGreaterThan(0);

  const canvas = page.locator(".reflect canvas");
  const rendered = await canvas.evaluate((c) => c.toDataURL());
  await page.screenshot({ path: testInfo.outputPath("detailed.png") });
  const download = page.waitForEvent("download");
  await click("Download mirror preview");
  await (await download).saveAs(testInfo.outputPath("download.png"));
  await click("Compare");
  await expect(canvas).toHaveAttribute("aria-label", "Original photo");
  const changes = await canvas.evaluate(async (c, src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const tmp = document.createElement("canvas");
    tmp.width = c.width;
    tmp.height = c.height;
    const ctx = tmp.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const original = c
      .getContext("2d")
      .getImageData(0, 0, c.width, c.height).data;
    const preview = ctx.getImageData(0, 0, c.width, c.height).data;
    let head = 0,
      body = 0;
    // The sample head ends above the first 15.3% of the portrait.
    for (let i = 0; i < original.length; i++)
      if (original[i] !== preview[i]) {
        if (i < original.length * 0.153) head++;
        else body++;
      }
    return { head, body };
  }, rendered);
  expect(changes.head).toBe(0);
  expect(changes.body).toBeGreaterThan(60000);
  await click("Show look");
  await click("Quick preview");
  await expect(button("Adjust")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("quick.png") });
  await click("AI preview");
  await click("Expand outfit");
  await expect(page.locator("dialog .compareLabel")).toHaveText("AI preview");
  await click("Close preview");
  await click("Next top");
  await expect(page.locator(".compareLabel")).toHaveCount(0);
  await click("Mirror photo");
  await click("Remove mirror photo");
  await expect(canvas).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});
