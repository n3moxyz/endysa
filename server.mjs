import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { importProduct } from "./import.mjs";
const types = {
  ".js": "text/javascript",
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
    "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  if (req.url === "/api/import") return importProduct(req, res);
  try {
    const path = req.url.split("?")[0];
    const file = path === "/" ? "/index.html" : path;
    if (
      !/^\/(?:assets\/|pieces\/)?[a-zA-Z0-9_.-]+$/.test(file) ||
      !types[extname(file)]
    )
      throw Error();
    const data = await readFile(new URL("./dist" + file, import.meta.url));
    res.setHeader("Content-Type", types[extname(file)]);
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
}).listen(5299, "127.0.0.1", () =>
  console.log("Pairly preview listening on port 5299"),
);
