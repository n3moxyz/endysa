import { Crop } from "./crop";
import { useState, type FormEvent } from "react";
import {
  Crop as CropIcon,
  Camera,
  ChevronLeft,
  ChevronRight,
  Link2,
  ImagePlus,
  Trash2,
  LoaderCircle,
} from "lucide-react";
import { categories, guessCategory, type Category, type Item } from "./model";
import { prepare } from "./photos";

async function request(url: string) {
  const res = await fetch("/api/import", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Pairly": "1" },
    body: JSON.stringify({ url }),
  });
  if (!res.ok)
    throw Error(
      "This shop didn’t share a photo. Try a direct image link or upload a photo.",
    );
  return res;
}
export function Editor({
  bottom,
  item,
  save,
  remove,
}: {
  bottom: boolean;
  item?: Item;
  save: (item: Item) => Promise<void>;
  remove: (item: Item) => void;
}) {
  const [entry, setEntry] = useState<Item>(
    () =>
      item ?? {
        name: "",
        category: bottom ? "Skirt" : "Blouse",
        id: crypto.randomUUID(),
        photo: "",
        price: "",
        size: "",
        currency: "SGD",
        brand: "",
        color: "",
      },
  );
  const [mode, setMode] = useState<"photo" | "link">("photo");
  const [link, setLink] = useState("");
  const [cropping, setCropping] = useState(false);
  const [uncropped, setUncropped] = useState<typeof prepared | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [prepared, setPrepared] = useState({
    original: entry.photo,
    clean: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function task(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try another photo.");
    } finally {
      setBusy(false);
    }
  }
  async function photo(blob: Blob, clean: boolean, cropped = false) {
    const pair = await prepare(blob);
    if (!cropped) setUncropped(null);
    setPrepared(pair);
    setEntry((prev) => ({
      ...prev,
      photo: (clean && pair.clean) || pair.original,
    }));
  }
  async function pick(i: number, urls = images) {
    const res = await request(urls[i]);
    if (!res.headers.get("content-type")?.startsWith("image/"))
      throw Error("Try another photo or upload one.");
    await photo(await res.blob(), true);
    setIndex(i);
  }
  async function load() {
    setImages([]);
    setIndex(0);
    const response = await request(link.trim());
    if (response.headers.get("content-type")?.startsWith("image/"))
      return photo(await response.blob(), true);
    const meta = await response.json();
    const price = /^\d+(\.\d{1,2})?$/.test(meta.price) ? meta.price : "";
    setPrepared({ original: "", clean: "" });
    setUncropped(null);
    setEntry((prev) => ({
      ...prev,
      photo: "",
      name: meta.name || prev.name,
      category: meta.name ? guessCategory(meta.name) : prev.category,
      brand: meta.brand || prev.brand,
      color: meta.color || prev.color,
      price: price || prev.price,
      currency: /^[A-Z]{3}$/.test(meta.currency)
        ? meta.currency
        : prev.currency,
    }));
    if (!meta.images?.length)
      throw Error("No product photo found. Upload a photo to finish.");
    setImages(meta.images);
    await pick(0, meta.images);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!entry.photo || !entry.name.trim()) {
      setError("Add a photo and a name to save this item.");
      return;
    }
    void task(() =>
      save({
        ...entry,
        name: entry.name.trim(),
        color: entry.color.trim(),
        brand: entry.brand.trim(),
        size: entry.size.trim(),
      }),
    );
  }
  if (cropping)
    return (
      <Crop
        src={prepared.original}
        cancel={() => setCropping(false)}
        apply={(blob) => {
          setCropping(false);
          setUncropped(uncropped ?? prepared);
          void task(() => photo(blob, entry.photo === prepared.clean, true));
        }}
      />
    );
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <div className="switch">
          <button
            type="button"
            aria-pressed={mode === "photo"}
            onClick={() => setMode("photo")}
          >
            <Camera />
            Photo
          </button>
          <button
            type="button"
            aria-pressed={mode === "link"}
            onClick={() => setMode("link")}
          >
            <Link2 />
            Product link
          </button>
        </div>
        {mode === "link" && (
          <>
            <div className="row">
              <input
                aria-label="Product link"
                placeholder="Paste an https:// product link"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void task(load);
                  }
                }}
              />
              <button
                type="button"
                className="solid"
                disabled={!link.trim()}
                onClick={() => task(load)}
              >
                Import
              </button>
            </div>
            <small>
              Pairly fetches this public link through the preview server. Check
              the details before saving.
            </small>
          </>
        )}
        <div className="drop">
          {entry.photo && <img src={entry.photo} alt="Item preview" />}
          {mode === "photo" && (
            <label className="upload">
              <ImagePlus />
              {entry.photo ? "Replace photo" : "Take or choose a photo"}
              <input
                type="file"
                aria-label="Choose photo"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void task(() => photo(file, false));
                  e.target.value = "";
                }}
              />
            </label>
          )}
          {!entry.photo && mode === "link" && !busy && (
            <span>Photo preview</span>
          )}
          {busy && <LoaderCircle className="spin" />}
        </div>
        {mode === "link" && images.length > 1 && (
          <div className="row pager">
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() =>
                task(() => pick((index + images.length - 1) % images.length))
              }
            >
              <ChevronLeft />
            </button>
            Photo {index + 1} of {images.length}
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => task(() => pick((index + 1) % images.length))}
            >
              <ChevronRight />
            </button>
          </div>
        )}
        {entry.photo && (
          <div className="cropTools">
            <button type="button" onClick={() => setCropping(true)}>
              <CropIcon />
              Crop photo
            </button>
            {uncropped && (
              <button
                type="button"
                onClick={() => {
                  setEntry({ ...entry, photo: uncropped.original });
                  setPrepared(uncropped);
                  setUncropped(null);
                }}
              >
                Undo crop
              </button>
            )}
          </div>
        )}
        {prepared.clean && (
          <label className="check">
            <input
              type="checkbox"
              checked={entry.photo === prepared.clean}
              onChange={(e) =>
                setEntry({
                  ...entry,
                  photo: e.target.checked ? prepared.clean : prepared.original,
                })
              }
            />
            Remove white background
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="fields">
          <label className="full">
            Item name
            <input
              maxLength={100}
              placeholder="Cotton blouse"
              value={entry.name}
              onChange={(e) => setEntry({ ...entry, name: e.target.value })}
            />
          </label>
          <label>
            Category
            <select
              value={entry.category}
              onChange={(e) =>
                setEntry({ ...entry, category: e.target.value as Category })
              }
            >
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Color
            <input
              maxLength={40}
              placeholder="White"
              value={entry.color}
              onChange={(e) => setEntry({ ...entry, color: e.target.value })}
            />
          </label>
          <label>
            Brand
            <input
              maxLength={50}
              placeholder="Brand name"
              value={entry.brand}
              onChange={(e) => setEntry({ ...entry, brand: e.target.value })}
            />
          </label>
          <label>
            Size
            <input
              maxLength={20}
              placeholder="S, 28, UK 8…"
              value={entry.size}
              onChange={(e) => setEntry({ ...entry, size: e.target.value })}
            />
          </label>
          <label>
            Price paid
            <input
              type="number"
              step="0.01"
              min="0"
              max="99999999"
              inputMode="decimal"
              placeholder="0.00"
              value={entry.price}
              onChange={(e) => setEntry({ ...entry, price: e.target.value })}
            />
          </label>
          <label>
            Currency
            <input
              required
              maxLength={3}
              pattern="[A-Z]{3}"
              title="Three-letter currency code"
              value={entry.currency}
              onChange={(e) =>
                setEntry({ ...entry, currency: e.target.value.toUpperCase() })
              }
            />
          </label>
        </div>
        <div className="actions">
          {item && (
            <button
              type="button"
              className="circle"
              aria-label="Delete item"
              onClick={() => remove(item)}
            >
              <Trash2 />
            </button>
          )}
          <button type="submit" className="solid">
            {item ? "Save changes" : "Add to closet"}
          </button>
        </div>
        <small>
          Saved in this browser only. Clearing site data removes your closet.
        </small>
      </fieldset>
    </form>
  );
}
