import { createServer } from "node:http";
import { open } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { extname } from "node:path";
import { importProduct } from "./import.mjs";
import { serveMirror } from "./mirror-files.mjs";
import { catalogue } from "./catalogue.mjs";
try {
  process.loadEnvFile(new URL(".env.local", import.meta.url));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const serveCatalogue = catalogue(process.env.OPENAI_API_KEY);
const types = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".onnx": "application/octet-stream",
  ".wasm": "application/wasm",
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};
createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
  );
  if (req.url === "/api/catalogue") return serveCatalogue(req, res);
  if (req.url === "/api/import") return importProduct(req, res);
  if (req.url?.startsWith("/mirror-")) return serveMirror(req, res);
  try {
    const path = req.url.split("?")[0];
    const file = path === "/" ? "/index.html" : path;
    if (
      !/^\/(?:assets\/|pieces\/)?[a-zA-Z0-9_.-]+$/.test(file) ||
      !types[extname(file)]
    )
      throw Error();
    if (req.method !== "GET" && req.method !== "HEAD")
      return res.writeHead(405).end();
    const handle = await open(new URL("./dist" + file, import.meta.url));
    try {
      res.setHeader("Content-Type", types[extname(file)]);
      res.setHeader("Content-Length", (await handle.stat()).size);
      res.setHeader(
        "Cache-Control",
        file.startsWith("/assets/") || file.endsWith(".onnx")
          ? "private, max-age=31536000, immutable"
          : "no-cache",
      );
      if (req.method === "HEAD") return res.end();
      await pipeline(handle.createReadStream({ autoClose: false }), res);
    } finally {
      await handle.close();
    }
  } catch {
    if (!res.headersSent && !res.destroyed) res.writeHead(404).end();
  }
}).listen(Number(process.env.ENDYSA_PORT || 5299), "127.0.0.1", () =>
  console.log(
    "Endysa preview listening on port",
    process.env.ENDYSA_PORT || 5299,
  ),
);
