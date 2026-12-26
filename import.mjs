import https from "node:https";
import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { Parser } from "htmlparser2";
import manifest from "./package.json" with { type: "json" };

export function publicURL(value, base) {
  if (typeof value !== "string" || !value.trim() || value.length > 4096)
    throw Error();
  const url = new URL(value, base);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !url.hostname.includes(".") ||
    ipaddr.isValid(url.hostname)
  )
    throw Error();
  return url;
}
// Resolve once per hop. Pin the vetted IPv4 address while retaining TLS hostname checks.
export function allowed(address) {
  const ip = ipaddr.parse(address);
  return (
    ip.kind() === "ipv4" &&
    ip.range() === "unicast" &&
    !ip.match(ipaddr.parse("100.64.0.0"), 10)
  );
}
async function download(url, signal, hops = 0) {
  if (hops > 4) throw Error();
  const { address } = await lookup(url.hostname, { family: 4 });
  if (!allowed(address)) throw Error();
  const res = await new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        signal,
        agent: false,
        family: 4,
        lookup: (_host, _opts, cb) => cb(null, address, 4),
        headers: {
          "User-Agent":
            "Endysa/" + manifest.version + " (wardrobe product preview)",
          Accept: "text/html,image/webp,image/jpeg,image/png,image/avif",
        },
      },
      resolve,
    );
    req.on("error", reject);
  });
  if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
    res.destroy();
    return download(publicURL(res.headers.location, url), signal, hops + 1);
  }
  const type = res.headers["content-type"]?.split(";")[0].trim().toLowerCase();
  const html = type === "text/html";
  if (
    res.statusCode !== 200 ||
    (!html &&
      !["image/png", "image/jpeg", "image/webp", "image/avif"].includes(type))
  ) {
    res.destroy();
    throw Error();
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of res) {
    length += chunk.length;
    if (length > (html ? 5 : 10) * 1024 * 1024) throw Error();
    chunks.push(chunk);
  }
  return { url, html, type, body: Buffer.concat(chunks) };
}
function productOf(value, url, depth = 0) {
  if (depth > 8 || !value || typeof value !== "object") return;
  const types = [value["@type"]].flat().map((t) => String(t).split("/").at(-1));
  if (types.includes("Product")) return value;
  if (types.includes("ProductGroup")) {
    const variants = [value.hasVariant].flat().filter(Boolean);
    const selected =
      variants.find((v) => {
        try {
          return publicURL(v.url, url).href === String(url);
        } catch {
          return false;
        }
      }) ?? variants[0];
    return {
      ...value,
      ...selected,
      image: [selected?.image, value.image].flat(),
    };
  }
  for (const child of Array.isArray(value) ? value : (value["@graph"] ?? [])) {
    const hit = productOf(child, url, depth + 1);
    if (hit) return hit;
  }
}
export function parseProduct(html, url) {
  const tags = new Map();
  const gallery = [];
  // Some shops put the gallery and offer only in HTML Product microdata.
  // Read the first Product scope and ignore images from recommendations.
  const micro = new Map(),
    photos = [];
  let depth = 0,
    productDepth = 0,
    nestedProduct = 0,
    finished = false;
  let field = null,
    title = "";
  let obj,
    script = null;
  const parser = new Parser({
    onopentag(name, attrs) {
      depth++;
      if (
        !finished &&
        /^https?:\/\/(?:www\.)?schema\.org\/Product\/?$/i.test(
          attrs.itemtype || "",
        )
      ) {
        if (!productDepth) productDepth = depth;
        else if (!nestedProduct) nestedProduct = depth;
      }
      const property = (attrs.itemprop || "").toLowerCase();
      if (productDepth && !nestedProduct && property === "image") {
        const src =
          attrs.content || attrs["data-src"] || attrs.src || attrs.href;
        if (src) photos.push(src);
      }
      if (
        !field &&
        (name === "title" ||
          (productDepth &&
            !nestedProduct &&
            ["name", "price", "pricecurrency", "color", "brand"].includes(
              property,
            )))
      ) {
        field = {
          depth,
          key: name === "title" ? "title" : property,
          text: attrs.content || "",
          fixed: !!attrs.content,
        };
      }
      const key = (attrs.property || attrs.name || "").toLowerCase();
      if (
        name === "meta" &&
        [
          "og:image",
          "og:image:url",
          "og:image:secure_url",
          "twitter:image",
          "twitter:image:src",
        ].includes(key) &&
        attrs.content
      )
        gallery.push(attrs.content);
      if (name === "link" && attrs.rel === "image_src" && attrs.href)
        gallery.push(attrs.href);
      if (name === "meta" && key && attrs.content && !tags.has(key))
        tags.set(key, attrs.content);
      if (name === "script" && attrs.type?.includes("ld+json") && !obj)
        script = "";
    },
    ontext(text) {
      if (script !== null) script += text;
      else if (field && !field.fixed && field.text.length < 512)
        field.text += text;
    },
    onclosetag(name) {
      if (field?.depth === depth) {
        const value = field.text.replace(/\s+/g, " ").trim();
        if (field.key === "title") title = value;
        else if (value && !micro.has(field.key)) micro.set(field.key, value);
        field = null;
      }
      if (depth === nestedProduct) nestedProduct = 0;
      if (depth === productDepth) {
        productDepth = 0;
        finished = true;
      }
      depth--;
      if (name === "script" && script !== null) {
        try {
          obj = productOf(JSON.parse(script), url);
        } catch {}
        script = null;
      }
    },
  });
  parser.end(html);
  const images = new Set();
  for (const raw of [obj?.image, ...photos, ...gallery].flat()) {
    try {
      images.add(publicURL(raw?.url ?? raw?.contentUrl ?? raw, url).href);
    } catch {}
    if (images.size >= 10) break;
  }
  const offer = [obj?.offers].flat()[0];
  const str = (s, n = 100) =>
    typeof s === "string" || typeof s === "number"
      ? String(s).trim().slice(0, n)
      : "";
  const name = str(obj?.name || micro.get("name") || tags.get("og:title"));
  // Accept a title suffix only for a matching first-party shop domain.
  const suffix = title.startsWith(name + " - ")
    ? title.slice(name.length + 3).trim()
    : "";
  const shop =
    suffix &&
    new URL(url).hostname
      .split(".")
      .includes(suffix.toLowerCase().replace(/[^a-z0-9]/g, ""))
      ? suffix
      : "";
  return {
    images: [...images],
    name,
    brand: str(
      obj?.brand?.name ||
        obj?.brand ||
        tags.get("product:brand") ||
        micro.get("brand") ||
        shop,
      50,
    ),
    price: str(
      offer?.price ?? tags.get("product:price:amount") ?? micro.get("price"),
      14,
    ),
    currency: str(
      offer?.priceCurrency ||
        tags.get("product:price:currency") ||
        micro.get("pricecurrency"),
      3,
    ),
    color: str(
      obj?.color || tags.get("product:color") || micro.get("color"),
      40,
    ),
  };
}
let active = 0;
export async function importProduct(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json" ||
    req.headers["x-endysa"] !== "1" ||
    active >= 4
  ) {
    res.writeHead(400).end();
    return;
  }
  active++;
  try {
    // Vercel may already have parsed the JSON. Local Node requests are streams.
    let input = req.body;
    if (input === undefined) {
      let raw = "";
      for await (const part of req) {
        raw += part;
        if (raw.length > 8192) throw Error();
      }
      input = JSON.parse(raw);
    } else if (JSON.stringify(input).length > 8192) {
      throw Error();
    }
    const result = await download(
      publicURL(input.url),
      AbortSignal.timeout(12000),
    );
    if (result.html) {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(parseProduct(result.body.toString(), result.url)));
    } else {
      res.setHeader("Content-Type", result.type);
      res.end(result.body);
    }
  } catch {
    res.writeHead(422).end();
  } finally {
    active--;
  }
}
