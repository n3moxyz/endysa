import { Crop } from "./crop";
import {
  useState,
  useRef,
  useEffect,
  type FormEvent,
  type ChangeEvent,
} from "react";
import {
  Crop as CropIcon,
  Camera,
  Check,
  Link2,
  ImagePlus,
  Trash2,
  LoaderCircle,
} from "lucide-react";
import { categories, guessCategory, type Category, type Item } from "./model";
import { prepare } from "./photos";
import { fetchProduct, loadPhotos, fallback, type Photo } from "./shop";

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
  const [uncropped, setUncropped] = useState<Photo | null>(null);
  const [gallery, setGallery] = useState<Photo[]>([]);
  const [index, setIndex] = useState(-1);
  const [prepared, setPrepared] = useState<Photo>({
    original: entry.photo,
    clean: "",
  });
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const waiting = loading && !gallery.length;
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const linkField = useRef<HTMLInputElement>(null);
  useEffect(() => () => pending.current?.abort(), []);
  function cancel() {
    pending.current?.abort();
    setLoading(false);
    setError("");
  }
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
  function choose(pair: Photo, position: number, clean: boolean) {
    setUncropped(null);
    setIndex(position);
    setPrepared(pair);
    setEntry((prev) => ({
      ...prev,
      photo: (clean && pair.clean) || pair.original,
    }));
  }
  function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    cancel();
    void task(async () => {
      const pair = await prepare(file);
      setGallery([]);
      choose(pair, -1, false);
    });
  }
  async function load(value: string) {
    cancel();
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setLoading(true);
    setGallery([]);
    setIndex(-1);
    try {
      const data = await fetchProduct(value.trim(), signal);
      if (signal.aborted) return;
      if ("original" in data) {
        choose(data, -1, true);
        return;
      }
      const price = /^\d+(\.\d{1,2})?$/.test(data.price) ? data.price : "";
      setPrepared({ original: "", clean: "" });
      setUncropped(null);
      setEntry((prev) => ({
        ...prev,
        photo: "",
        name: data.name,
        category: data.name ? guessCategory(data.name) : prev.category,
        brand: data.brand,
        color: data.color,
        price,
        currency: /^[A-Z]{3}$/.test(data.currency) ? data.currency : "SGD",
      }));
      let first = true;
      await loadPhotos(data.images, signal, (pair) => {
        setGallery((prev) => [...prev, pair]);
        if (first) {
          choose(pair, 0, true);
          first = false;
        }
      });
    } catch (e) {
      if (!signal.aborted)
        setError(
          e instanceof Error && e.message.startsWith("Use a public")
            ? e.message
            : fallback,
        );
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (waiting) return;
    if (!entry.photo || !entry.name.trim()) {
      setError("Add a photo and a name to save this item.");
      return;
    }
    cancel();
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
          void task(async () => {
            const pair = await prepare(blob);
            setUncropped(uncropped ?? prepared);
            setPrepared(pair);
            setEntry({
              ...entry,
              photo:
                (entry.photo === prepared.clean && pair.clean) || pair.original,
            });
          });
        }}
      />
    );
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <div className="entry">
          <section className="source">
            <div className="switch">
              <button
                type="button"
                aria-pressed={mode === "photo"}
                onClick={() => {
                  cancel();
                  setMode("photo");
                }}
              >
                <Camera />
                Photo
              </button>
              <button
                type="button"
                aria-pressed={mode === "link"}
                onClick={() => {
                  setError("");
                  setMode("link");
                  requestAnimationFrame(() => linkField.current?.focus());
                }}
              >
                <Link2 />
                Product link
              </button>
            </div>
            {mode === "link" && (
              <>
                <div className="row">
                  <input
                    ref={linkField}
                    aria-label="Product link"
                    inputMode="url"
                    autoCapitalize="off"
                    placeholder="Paste a product link"
                    value={link}
                    onChange={(e) => {
                      cancel();
                      setLink(e.target.value);
                      setGallery([]);
                    }}
                    onPaste={(e) => {
                      const url = e.clipboardData.getData("text").trim();
                      if (!/^https:\/\/\S+$/i.test(url)) return;
                      e.preventDefault();
                      setLink(url);
                      void load(url);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void load(link);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="solid"
                    disabled={loading || !link.trim()}
                    onClick={() => load(link)}
                  >
                    Import
                  </button>
                </div>
                {!gallery.length && !loading && !error && (
                  <small>
                    Paste a public shop link to load its photos and item
                    details.
                  </small>
                )}
                {loading && (
                  <div role="status" className="loading">
                    <LoaderCircle className="spin" />
                    Finding photos…
                  </div>
                )}
                {gallery.length > 0 && (
                  <>
                    <div
                      className="gallery"
                      role="group"
                      aria-label="Choose a shop photo"
                    >
                      {gallery.map(
                        (photo, i) =>
                          photo && (
                            <button
                              type="button"
                              key={i}
                              aria-label={"Use photo " + (i + 1)}
                              aria-pressed={index === i}
                              onClick={() => choose(photo, i, true)}
                            >
                              <img src={photo.original} alt="" />
                              {index === i && (
                                <span className="tick">
                                  <Check />
                                </span>
                              )}
                            </button>
                          ),
                      )}
                    </div>
                  </>
                )}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {mode === "link" && error && (
              <button
                className="outline"
                type="button"
                onClick={() => {
                  cancel();
                  setMode("photo");
                }}
              >
                Use a photo
              </button>
            )}
            {!waiting && (entry.photo || mode === "photo") && (
              <div className={"drop" + (entry.photo ? " filled" : "")}>
                {entry.photo ? (
                  <img src={entry.photo} alt="Item preview" />
                ) : (
                  <>
                    <ImagePlus />
                    <p>
                      Photograph the piece on a plain background or choose an
                      existing photo.
                    </p>
                  </>
                )}
                {mode === "photo" && (
                  <div className="uploadRow">
                    <label className="upload camera">
                      <Camera />
                      Take photo
                      <input
                        type="file"
                        aria-label="Take photo"
                        accept="image/*"
                        capture="environment"
                        onChange={upload}
                      />
                    </label>
                    <label className="upload">
                      {entry.photo ? "Replace photo" : "Choose photo"}
                      <input
                        type="file"
                        aria-label="Choose photo"
                        accept="image/*"
                        onChange={upload}
                      />
                    </label>
                  </div>
                )}
                {busy && <LoaderCircle className="spin" />}
              </div>
            )}
            {entry.photo && !waiting && (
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
            {prepared.clean && !waiting && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={entry.photo === prepared.clean}
                  onChange={(e) =>
                    setEntry({
                      ...entry,
                      photo: e.target.checked
                        ? prepared.clean
                        : prepared.original,
                    })
                  }
                />
                Remove white background
              </label>
            )}
          </section>
          <section className="record">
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
                  placeholder="Optional"
                  value={entry.color}
                  onChange={(e) =>
                    setEntry({ ...entry, color: e.target.value })
                  }
                />
              </label>
              <label>
                Brand
                <input
                  maxLength={50}
                  placeholder="Brand name"
                  value={entry.brand}
                  onChange={(e) =>
                    setEntry({ ...entry, brand: e.target.value })
                  }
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
                  onChange={(e) =>
                    setEntry({ ...entry, price: e.target.value })
                  }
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
                    setEntry({
                      ...entry,
                      currency: e.target.value.toUpperCase(),
                    })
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
              <button type="submit" className="solid" disabled={waiting}>
                {item ? "Save changes" : "Add to wardrobe"}
              </button>
            </div>
            <small>
              Saved in this browser only. Clearing site data removes your
              wardrobe.
            </small>
          </section>
        </div>
      </fieldset>
    </form>
  );
}
