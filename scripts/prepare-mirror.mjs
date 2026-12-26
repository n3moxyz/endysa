// Optional local installation. Convert the pinned Apache-2.0 checkpoint into WebGPU weight shards.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, rename, stat, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const version = "b56146615d758bcdfa0af3083b567c459ac8cde5";
const hash = "d6cd38286885bc29fa487ea9383f80ffeb95862e7747c630d42c5d3c05bdd35a";
const url =
  "https://huggingface.co/fashn-ai/fashn-vton-1.5/resolve/" +
  version +
  "/model.safetensors";
const folder = fileURLToPath(new URL("../.models/", import.meta.url));
const path = join(folder, "fashn-v1.5.safetensors");
const dir = join(folder, "mirror-d6cd3828-1");
await mkdir(dir, { recursive: true });
async function verify(file) {
  const check = createHash("sha256");
  for await (const chunk of createReadStream(file)) check.update(chunk);
  if (check.digest("hex") !== hash)
    throw Error(
      "Incorrect FASHN checkpoint checksum. No weights were imported.",
    );
}
if ((await stat(path).catch(() => null))?.isFile()) await verify(path);
else {
  console.info("Downloading FASHN VTON 1.5 (1.94 GB)…");
  const res = await fetch(url, { signal: AbortSignal.timeout(3600000) });
  if (!res.ok || !res.body) throw Error("Download failed. HTTP " + res.status);
  await pipeline(res.body, createWriteStream(path + ".part"));
  await verify(path + ".part");
  await rename(path + ".part", path);
}
const source = await open(path);
async function read(start, size) {
  const buf = Buffer.alloc(size);
  let pos = 0;
  while (pos < size) {
    const { bytesRead } = await source.read(buf, pos, size - pos, start + pos);
    if (!bytesRead) throw Error("Incomplete checkpoint");
    pos += bytesRead;
  }
  return buf;
}
const length = Number((await read(0, 8)).readBigUInt64LE());
const tensors = JSON.parse((await read(8, length)).toString("utf8"));
const half = new Uint16Array(65536);
for (let i = 0; i < 65536; i++) {
  const exponent = ((i >> 7) & 255) - 127;
  const fraction = i & 127;
  if (exponent > 15) half[i] = 31743;
  else if (exponent >= -14) half[i] = ((exponent + 15) << 10) | (fraction << 3);
  else half[i] = Math.round((128 + fraction) * 2 ** (exponent + 17));
  half[i] |= i & 32768;
}
function convert(bytes, name, shape) {
  const src = new Uint16Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength / 2,
  );
  const dst = new Uint16Array(src.length);
  const transpose =
    shape.length > 1 &&
    name !== "y_embedder.weight" &&
    !name.includes("_mod.") &&
    !name.includes("modulation.") &&
    !name.startsWith("t_embedder.");
  if (transpose) {
    const rows = shape[0],
      cols = src.length / rows;
    // Tiled transpose keeps the inner matrix product contiguous in the shader.
    for (let start = 0; start < cols; start += 32) {
      const end = Math.min(start + 32, cols);
      for (let i = 0; i < rows; i++)
        for (let j = start; j < end; j++)
          dst[j * rows + i] = half[src[i * cols + j]];
    }
  } else for (let i = 0; i < src.length; i++) dst[i] = half[src[i]];
  return new Uint8Array(dst.buffer);
}
const files = [];
let entries = [],
  offset = 0;
async function flush() {
  const name = files.length + ".bin";
  const data = Buffer.concat(entries.map((e) => e.data));
  const sha = createHash("sha256").update(data).digest("hex");
  await writeFile(join(dir, name + ".part"), data);
  await rename(join(dir, name + ".part"), join(dir, name));
  files.push({
    name,
    sha,
    length: data.length,
    entries: entries.map(({ name, size }) => [name, size]),
  });
  entries = [];
  offset = 0;
}
for (const [name, { shape, dtype, data_offsets: range }] of Object.entries(
  tensors,
)) {
  if (name === "__metadata__" || name === "patch_mixer_token") continue;
  if (dtype !== "BF16") throw Error("Invalid checkpoint format");
  const size = range[1] - range[0];
  if (offset + size > 32 * 1024 * 1024) await flush();
  const bytes = await read(8 + length + range[0], size);
  entries.push({ name, data: convert(bytes, name, shape), size });
  offset += size;
}
if (entries.length) await flush();
await source.close();
await writeFile(join(dir, "index.json"), JSON.stringify(files));
console.info("Prepared", files.length, "local mirror files.");
