import { createHash, randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";

const version = "61f4ff3c508b899904e495cefbbaff9cacadeb45";
async function install(name, hash, url) {
  const target = new URL(
    "../public/" + name + "-" + hash.slice(0, 8) + ".onnx",
    import.meta.url,
  );
  const valid = (data) =>
    createHash("sha256").update(data).digest("hex") === hash;
  const local = await readFile(target).catch((err) => {
    if (err.code !== "ENOENT") throw err;
  });
  if (!local || !valid(local)) {
    console.info("Fetching " + name + " for local use…");
    const response = await fetch(url, { signal: AbortSignal.timeout(240000) });
    if (!response.ok)
      throw Error(
        "Model fetch failed (" +
          response.status +
          "). Run npm run model to retry.",
      );
    const data = new Uint8Array(await response.arrayBuffer());
    if (!valid(data))
      throw Error(
        "Unexpected model checksum. The downloaded file was discarded.",
      );
    const temp = new URL(randomUUID() + ".onnx", target);
    await writeFile(temp, data);
    await rename(temp, target);
  }
}
await install(
  "schp-atr",
  "4420d8db8c1f266967c89485786b01209f6d405f320fc0f87e8ced49392cefb5",
  "https://huggingface.co/pirocheto/schp-atr-18/resolve/" +
    version +
    "/onnx/schp-atr-18-int8-static.onnx",
);
await install(
  "u2netp",
  "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",
  "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
);
