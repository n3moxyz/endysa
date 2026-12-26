import { open } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

// The mirror accepts no user input over HTTP. Serve only local, versioned model files.
export async function serveMirror(req, res) {
  const path = req.url?.split("?")[0];
  if (!/^\/mirror-d6cd3828-1\/(?:index\.json|\d{1,3}\.bin)$/.test(path))
    return res.writeHead(404).end();
  if (req.method !== "GET" && req.method !== "HEAD")
    return res.writeHead(405).end();
  try {
    const file = await open(new URL("./.models" + path, import.meta.url));
    try {
      res.setHeader(
        "Content-Type",
        path.endsWith(".json")
          ? "application/json"
          : "application/octet-stream",
      );
      res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
      res.setHeader("Content-Length", (await file.stat()).size);
      if (req.method === "HEAD") return res.end();
      await pipeline(file.createReadStream({ autoClose: false }), res);
    } finally {
      await file.close();
    }
  } catch {
    if (!res.headersSent && !res.destroyed) res.writeHead(404).end();
  }
}
