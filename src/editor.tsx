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
  ScanLine,
  Images,
} from "lucide-react";
import { guessCategory, type Item } from "./model";
import { ItemFields } from "./fields";
import { Extraction, type SavePieces } from "./vision/extraction";
import { prepare } from "./photos";
import { fetchProduct, loadPhotos, fallback, type Photo } from "./shop";

export function Editor({
  bottom,
  outfitFirst,
  item,
  isolate,
  save,
  savePieces,
  remove,
}: {
  bottom: boolean;
  outfitFirst: boolean;
  item?: Item;
  isolate?: boolean;
  save: (item: Item) => Promise<void>;
  savePieces: SavePieces;
  remove: (item: Item) => void;
}) {
  const [initial] = useState<Item>(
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
  const [entry, setEntry] = useState(initial);
  const [mode, setMode] = useState<"photo" | "link">("photo");
  const [scan, setScan] = useState<string | null>(
    isolate && item ? item.photo : outfitFirst ? "" : null,
  );
  const [single, setSingle] = useState(false);
  const [link, setLink] = useState("");
  const [imported, setImported] = useState("");
  const [needsCategory, setNeedsCategory] = useState(false);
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
  const [submitted, setSubmitted] = useState(false);
  const validation = useRef<HTMLParagraphElement>(null);
  const pending = useRef<AbortController | null>(null);
  const linkField = useRef<HTMLInputElement>(null);
  useEffect(() => () => pending.current?.abort(), []);
  function cancel() {
    pending.current?.abort();
    setLoading(false);
    setError("");
    setSubmitted(false);
  }
  function changeLink(value: string) {
    cancel();
    setLink(value);
    setGallery([]);
    setIndex(-1);
    // A new purchase must not inherit a previous shop photo or its details.
    if (imported && value.trim() !== imported) {
      setImported("");
      setNeedsCategory(false);
      setEntry(initial);
      setPrepared({ original: initial.photo, clean: "" });
      setUncropped(null);
    }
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
      reconstructed: undefined,
      cutout: false,
    }));
  }
  function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    cancel();
    void task(async () => {
      const pair = await prepare(file);
      setLink("");
      setImported("");
      setGallery([]);
      choose(pair, -1, false);
    });
  }
  async function load(value: string) {
    changeLink(value);
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setLoading(true);
    try {
      const data = await fetchProduct(value.trim(), signal);
      if (signal.aborted) return;
      if ("original" in data) {
        setNeedsCategory(
          !item && !bottom && entry.category === initial.category,
        );
        setImported(value.trim());
        choose(data, -1, true);
        return;
      }
      const price = /^\d+(\.\d{1,2})?$/.test(data.price) ? data.price : "";
      let first = true;
      await loadPhotos(data.images, signal, (pair) => {
        setGallery((prev) => [...prev, pair]);
        if (first) {
          setNeedsCategory(!item && !bottom && !data.name);
          setEntry((prev) => ({
            ...prev,
            name: data.name,
            category: data.name ? guessCategory(data.name) : prev.category,
            brand: data.brand,
            color: data.color,
            price,
            currency: /^[A-Z]{3}$/.test(data.currency) ? data.currency : "SGD",
          }));
          setImported(value.trim());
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
  const needsImport =
    mode === "link" && !!link.trim() && (imported !== link.trim() || !!error);
  const missing =
    !entry.photo && !entry.name.trim()
      ? "Add a photo and a name to save this item."
      : !entry.photo
        ? "Add a photo to save this item."
        : !entry.name.trim()
          ? "Enter an item name to save."
          : "";
  function submit(event: FormEvent) {
    event.preventDefault();
    if (waiting || needsImport) return;
    if (missing) {
      setSubmitted(true);
      requestAnimationFrame(() => {
        validation.current?.focus({ preventScroll: true });
        validation.current?.scrollIntoView({ block: "center" });
      });
      return;
    }
    cancel();
    void task(() =>
      save({
        ...entry,
        // A personal photo replacing a sample must survive “Hide sample items”.
        ...(item?.sample && item.photo !== entry.photo
          ? { sample: false }
          : {}),
        name: entry.name.trim(),
        color: entry.color.trim(),
        brand: entry.brand.trim(),
        size: entry.size.trim(),
      }),
    );
  }
  const hasDetails = !!(
    entry.name ||
    entry.brand ||
    entry.price ||
    entry.color ||
    entry.size
  );
  const tabs = (
    <div className="switch sourceTabs">
      {!item && (
        <button
          type="button"
          aria-pressed={scan === ""}
          onClick={() => {
            cancel();
            setScan("");
          }}
        >
          <Images />
          Outfit photo
        </button>
      )}
      <button
        type="button"
        aria-pressed={scan === null && mode === "photo"}
        onClick={() => {
          cancel();
          setScan(null);
          setMode("photo");
        }}
      >
        <Camera />
        {item ? "Photo" : "Single item"}
      </button>
      <button
        type="button"
        aria-pressed={scan === null && mode === "link"}
        onClick={() => {
          setScan(null);
          setError("");
          setMode("link");
          requestAnimationFrame(() => linkField.current?.focus());
        }}
      >
        <Link2 />
        Product link
      </button>
    </div>
  );
  if (scan !== null)
    return (
      <Extraction
        tabs={tabs}
        initial={scan || undefined}
        save={savePieces}
        single={single}
        back={() => {
          setScan(null);
          setSingle(false);
        }}
        one={
          item || (scan && (mode === "link" || hasDetails || single))
            ? {
                item: entry,
                use: (piece) => {
                  setNeedsCategory(false);
                  setEntry({
                    ...entry,
                    photo: piece.photo,
                    reconstructed: entry.reconstructed || piece.reconstructed,
                    cutout: true,
                    name: entry.name || piece.name,
                    category:
                      !needsCategory && (item || entry.name)
                        ? entry.category
                        : piece.category,
                    color: entry.color || piece.color,
                  });
                  setUncropped(uncropped ?? prepared);
                  setPrepared({ original: piece.photo, clean: "" });
                  setScan(null);
                  setSingle(false);
                },
              }
            : undefined
        }
      />
    );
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
            {tabs}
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
                    onChange={(e) => changeLink(e.target.value)}
                    onPaste={(e) => {
                      const url = e.clipboardData.getData("text").trim();
                      if (!/^https:\/\/\S+$/i.test(url)) return;
                      e.preventDefault();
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
                {!entry.cutout && (
                  <button
                    type="button"
                    onClick={() => {
                      cancel();
                      setScan(prepared.original);
                    }}
                  >
                    <ScanLine />
                    Find pieces
                  </button>
                )}
                {!entry.cutout && !prepared.clean && (
                  <button
                    type="button"
                    onClick={() => {
                      cancel();
                      setSingle(true);
                      setScan(prepared.original);
                    }}
                  >
                    Remove background
                  </button>
                )}
                <button type="button" onClick={() => setCropping(true)}>
                  <CropIcon />
                  Crop photo
                </button>
                {uncropped && (
                  <button
                    type="button"
                    onClick={() => {
                      setEntry({
                        ...entry,
                        photo: uncropped.original,
                        cutout: false,
                      });
                      setPrepared(uncropped);
                      setUncropped(null);
                    }}
                  >
                    {entry.cutout ? "Undo cutout" : "Undo crop"}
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
            <ItemFields
              entry={entry}
              setEntry={setEntry}
              onCategoryChosen={
                needsCategory ? () => setNeedsCategory(false) : undefined
              }
            />
            {submitted && missing && (
              <p ref={validation} role="alert" tabIndex={-1}>
                {missing}
              </p>
            )}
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
              <button
                type="submit"
                className="solid"
                disabled={waiting || needsImport}
              >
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
