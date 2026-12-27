import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ChevronLeft,
  Crop as CropIcon,
  Pencil,
  Maximize2,
  Plus,
} from "lucide-react";
import { assemble, complete, ids, slot, type Item } from "../model";
import { localPhoto } from "../photos";
import { Crop } from "../crop";
import type { Box } from "../crop-geometry";
import { PhotoPreview } from "./preview";
import { ItemFields } from "../fields";
import { Brush, makePhoto } from "./brush";
import { bounds, type Scene } from "./labels";
import { measure } from "./fit";
import {
  analyze,
  GroupPhotoError,
  isolateItem,
  sample,
  readPhoto,
} from "./scan";
import {
  dominantColor,
  newItem,
  suggest,
  titleFor,
  type PieceDraft,
} from "./pieces";
import { useCatalogue } from "./catalogue";
import { PhotoInput, Progress, nextPhoto } from "./input";

export type SavePieces = (
  items: Item[],
  asLook: boolean,
  portrait?: Scene,
  more?: boolean,
) => Promise<boolean>;
type Props = {
  tabs?: ReactNode;
  initial?: string;
  single?: boolean;
  existing?: Scene;
  back: () => void;
  save: SavePieces;
  one?: { item: Item; use: (item: Item) => void };
};
function extract(scene: Scene, product?: Item["category"]) {
  return suggest(scene, product).map(({ category, color, mask }) => ({
    item: { ...newItem(category, color), photo: makePhoto(scene.photo, mask) },
    mask,
    selected: true,
  }));
}

export function Extraction({
  tabs,
  initial,
  existing,
  back,
  save,
  one,
  single,
}: Props) {
  const [source, setSource] = useState(initial ?? existing?.src ?? "");
  const [scene, setScene] = useState<Scene | undefined>(existing);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const [pieces, setPieces] = useState<PieceDraft[]>([]);
  const [editing, edit] = useState<{
    index: number;
    original?: PieceDraft;
  } | null>(null);
  const [brushing, brush] = useState<number | null>(null);
  const [cropping, crop] = useState(false);
  const [original, setOriginal] = useState<{ src: string; box: Box }>();
  const [preview, setPreview] = useState<number | null>(null);
  const [record, setRecord] = useState(true);
  const [mirror, setMirror] = useState(false);
  const [saving, busy] = useState(false);
  const [queue, setQueue] = useState<File[]>([]);
  const [total, setTotal] = useState(1);
  const [skipped, setSkipped] = useState("");
  const [chosen, pick] = useState(0);
  const file = useRef<File | undefined>(undefined);
  const [group, setGroup] = useState(false);
  const catalogue = useCatalogue({
    source: one || single || group || initial ? "" : source,
    attempt,
    pieces,
    cropped: !!original,
    update: (next) => {
      setPieces(next);
      setError("");
    },
  });
  const root = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!source) return;
    setError("");
    setScene(undefined);
    setPieces([]);
    setMirror(false);
    setGroup(false);
    const controller = (pending.current = new AbortController());
    const { signal } = controller;
    async function load() {
      try {
        const scanned =
          existing?.src === source
            ? existing
            : single
              ? {
                  src: source,
                  photo: await readPhoto(source),
                  labels: new Uint8Array(),
                }
              : await analyze(source, signal, setStatus);
        if (signal.aborted) return;
        setScene(scanned);
        const found = single ? [] : extract(scanned, one?.item.category);
        if (!found.length && initial) {
          const mask = await isolateItem(scanned.photo, signal, setStatus);
          if (signal.aborted) return;
          if (mask) {
            const color = dominantColor(scanned.photo, mask);
            const item = newItem(one?.item.category ?? "Blouse", color);
            found.push({
              item: { ...item, photo: makePhoto(scanned.photo, mask) },
              mask,
              selected: true,
            });
          }
        }
        if (!found.length)
          throw Error(
            "No clear pieces found. Try a closer crop or cut one out by hand.",
          );
        setPieces(found);
        const exact = found.findIndex(
          (p) => one && p.item.category === one.item.category,
        );
        pick(
          exact >= 0
            ? exact
            : Math.max(
                0,
                found.findIndex(
                  (p) =>
                    one && slot(p.item.category) === slot(one.item.category),
                ),
              ),
        );
      } catch (e) {
        if (!signal.aborted) {
          if (e instanceof GroupPhotoError) {
            setGroup(true);
            crop(true);
          }
          setError(e instanceof Error ? e.message : "Try another photo.");
        }
      } finally {
        if (!signal.aborted) setStatus("");
      }
    }
    void load();
    return () => controller.abort();
  }, [source, attempt, existing, one?.item.category, single, initial]);

  useEffect(() => {
    root.current?.closest("dialog")?.scrollTo(0, 0);
  }, [source, editing, brushing, cropping]);
  function replace() {
    pending.current?.abort();
    setStatus("");
    setSource("");
    file.current = undefined;
    setOriginal(undefined);
    setError("");
    setScene(undefined);
    setPieces([]);
    setQueue([]);
    setTotal(1);
    setSkipped("");
    if (initial || existing) back();
  }
  function setRemaining(files: File[], skipped: number) {
    setQueue(files);
    setSkipped(
      skipped
        ? "Skipped " +
            skipped +
            " unreadable " +
            (skipped === 1 ? "photo." : "photos.")
        : "",
    );
  }
  async function advance() {
    busy(true);
    try {
      const {
        original,
        remaining,
        skipped,
        file: next,
      } = await nextPhoto(queue);
      file.current = next;
      setRemaining(remaining, skipped);
      setOriginal(undefined);
      setSource(original);
      setStatus("Preparing photo…");
      retry((n) => n + 1);
    } catch {
      replace();
      setSkipped(
        "Couldn’t read the remaining photos. Try JPEG, PNG, HEIC or WebP.",
      );
    } finally {
      busy(false);
    }
  }
  async function manual() {
    try {
      if (!scene)
        setScene({
          photo: await readPhoto(source),
          labels: new Uint8Array(),
          src: source,
        });
      brush(pieces.length);
    } catch {
      setError("Try another photo.");
    }
  }
  function toggle(index: number) {
    if (one) pick(index);
    else
      setPieces(
        pieces.map((p, i) =>
          i === index ? { ...p, selected: !p.selected } : p,
        ),
      );
  }
  const included = pieces
    .filter((p, i) => (one ? i === chosen : p.selected))
    .map((p) => p.item);
  const outfit = assemble(included);
  const compatible = complete(outfit) && ids(outfit).length === included.length;
  async function finish() {
    if (!included.length || saving) return;
    if (one) {
      one.use(included[0]);
      return;
    }
    busy(true);
    const reuse = existing?.src === source;
    const portrait =
      (mirror || reuse) && scene
        ? {
            ...scene,
            origins: {
              ...scene.origins,
              ...Object.fromEntries(
                pieces
                  .filter((p) => p.selected && !p.image)
                  .map((p) => [
                    p.item.id,
                    bounds(p.mask, scene.photo.width, 12)!,
                  ]),
              ),
            },
          }
        : undefined;
    try {
      if (
        (await save(
          included,
          compatible && record,
          portrait,
          queue.length > 0,
        )) &&
        queue.length
      )
        await advance();
    } finally {
      busy(false);
    }
  }

  if (cropping)
    return (
      <Crop
        src={original?.src ?? source}
        initial={original?.box}
        person={!single}
        cancel={() => {
          crop(false);
          if (status) retry((i) => i + 1);
        }}
        apply={(blob, box, region) => {
          void localPhoto(
            file.current ?? blob,
            false,
            file.current ? region : undefined,
          )
            .then((photo) => {
              setOriginal({ src: original?.src ?? source, box });
              setStatus("Finding pieces…");
              setError("");
              setPieces([]);
              setSource(photo.original);
              retry((i) => i + 1);
              crop(false);
            })
            .catch(() => {
              setStatus("");
              setError("Try a larger crop.");
              crop(false);
            });
        }}
      />
    );
  if (brushing !== null && (scene || pieces[brushing]?.image)) {
    const part = pieces[brushing];
    const picture = part?.image ?? scene!.photo;
    return (
      <Brush
        photo={picture}
        original={part?.mask ?? new Uint8Array(picture.width * picture.height)}
        manual={!part}
        cancel={() => brush(null)}
        apply={(mask, photo) => {
          setError("");
          if (part)
            setPieces(
              pieces.map((p, i) =>
                i === brushing ? { ...p, mask, item: { ...p.item, photo } } : p,
              ),
            );
          else {
            const item = newItem(
              one?.item.category ?? "Blouse",
              dominantColor(picture, mask),
            );
            setPieces([
              ...pieces,
              { item: { ...item, photo }, mask, selected: true },
            ]);
            pick(brushing);
            if (!one) edit({ index: brushing });
          }
          brush(null);
        }}
      />
    );
  }
  if (editing !== null) {
    const { index, original } = editing;
    const { item } = pieces[index];
    return (
      <div ref={root}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (item.name.trim()) edit(null);
          }}
        >
          <div className="entry">
            <div className="cutoutPreview">
              <button
                type="button"
                className="sourcePreview"
                aria-label="Enlarge cutout"
                onClick={() => setPreview(index)}
              >
                <img alt="Cutout preview" src={item.photo} />
                <Maximize2 />
              </button>
              <button
                type="button"
                className="outline"
                onClick={() => brush(index)}
              >
                Refine cutout
              </button>
            </div>
            <div className="record">
              <ItemFields
                entry={item}
                setEntry={(next) => {
                  if (
                    item.name === titleFor(item.category, item.color) &&
                    next.name === item.name
                  )
                    next.name = titleFor(next.category, next.color);
                  setPieces(
                    pieces.map((p, i) =>
                      i === index ? { ...p, item: next } : p,
                    ),
                  );
                }}
              />
              <div className="actions">
                <button
                  type="button"
                  className="outline"
                  onClick={() => {
                    setPieces(
                      original
                        ? pieces.map((p, i) => (i === index ? original : p))
                        : pieces.filter((_, i) => i !== index),
                    );
                    edit(null);
                  }}
                >
                  Cancel
                </button>
                <button className="solid" disabled={!item.name.trim()}>
                  Done
                </button>
              </div>
            </div>
          </div>
        </form>
        {preview !== null && (
          <PhotoPreview
            index={-1}
            title={item.name || "Cutout"}
            source={item.photo}
            pieces={[]}
            change={setPreview}
            toggle={toggle}
          />
        )}
      </div>
    );
  }
  return (
    <div ref={root} className={source ? "extraction" : "outfitStart"}>
      {!source ? (
        tabs
      ) : (
        <button
          className="back"
          onClick={initial || existing ? back : replace}
          disabled={saving || catalogue.waiting}
        >
          <ChevronLeft />
          {total > 1
            ? "Photo " + (total - queue.length) + " of " + total
            : existing
              ? "Back to mirror"
              : one
                ? "Back to item"
                : "Back to add item"}
        </button>
      )}
      {skipped && <p role="alert">{skipped}</p>}
      <div className="entry">
        <div
          className={
            "scanPhoto" +
            (original ? " cropped" : "") +
            (status ? " scanning" : "")
          }
        >
          {source ? (
            <button
              className="sourcePreview"
              aria-label="Enlarge outfit photo"
              disabled={saving}
              onClick={() => setPreview(-1)}
            >
              <img src={source} alt="Outfit photo" />
              <Maximize2 />
            </button>
          ) : (
            <img
              src={sample}
              alt="Example outfit with a light blue blouse and navy skirt"
            />
          )}
          {source && (
            <div className="cropTools">
              <button
                disabled={saving || !!catalogue.panel}
                onClick={() => {
                  pending.current?.abort();
                  crop(true);
                }}
              >
                <CropIcon />
                Crop photo
              </button>
              {!status &&
                !catalogue.panel &&
                (queue.length ? (
                  <button disabled={saving} onClick={advance}>
                    Skip photo
                  </button>
                ) : (
                  !existing && (
                    <button disabled={saving} onClick={replace}>
                      {initial ? "Change source" : "Change photo"}
                    </button>
                  )
                ))}
            </div>
          )}
        </div>
        <div className="review">
          {!source ? (
            <div className="intro">
              <h3>What you wore</h3>
              <p>
                Choose an outfit photo. Endysa finds the pieces automatically.
                You decide which ones to keep.
              </p>
              <PhotoInput
                choose={setSource}
                queue={(files, skipped, current) => {
                  file.current = current;
                  setRemaining(files, skipped);
                  setTotal(files.length + skipped + 1);
                }}
              />
              <button className="textLink" onClick={() => setSource(sample)}>
                Try the example photo
              </button>
              <small>
                Crop group photos around one person. The first local scan
                downloads about 84 MB. Sharing with OpenAI is optional.
              </small>
            </div>
          ) : status ? (
            <Progress status={status} cancel={replace} single={single} />
          ) : catalogue.panel ? (
            catalogue.panel
          ) : error || !pieces.length ? (
            <div className="intro">
              <h3>Check the photo</h3>
              <p role="alert">{error || "No local cutouts found."}</p>
              {catalogue.controls}
              <div className="actions">
                <button className="outline" onClick={() => retry((i) => i + 1)}>
                  Try again
                </button>
                <button className="solid" onClick={manual}>
                  Cut out by hand
                </button>
              </div>
            </div>
          ) : (
            <fieldset disabled={saving}>
              <h3>
                {one
                  ? pieces.length === 1
                    ? "Review cutout"
                    : "Choose a piece"
                  : "Review pieces"}
              </h3>
              <p>
                {one
                  ? pieces.length === 1
                    ? "Check the edges. Use the pencil to refine the cutout."
                    : "Choose the piece that belongs to this item."
                  : catalogue.active
                    ? "Check the recreated clothes closely. Hidden details are estimates."
                    : "Tap a piece to see it up close. Check the ones to keep."}
              </p>
              {catalogue.controls}
              <div className="found">
                {pieces.map(({ item, selected }, i) => {
                  const active = one ? chosen === i : selected;
                  return (
                    <div className="foundRow" key={item.id}>
                      <button
                        className="togglePiece"
                        aria-pressed={active}
                        aria-label={"Select " + item.name}
                        onClick={() => toggle(i)}
                      >
                        <span className="pick">{active && <Check />}</span>
                      </button>
                      <button
                        className="choosePiece"
                        aria-label={"Preview " + item.name}
                        onClick={() => setPreview(i)}
                      >
                        <span className="foundImage">
                          <img src={item.photo} alt={item.name} />
                        </span>
                        <span>
                          {item.name}
                          {item.reconstructed && (
                            <small className="generated">
                              AI reconstruction
                            </small>
                          )}
                        </span>
                      </button>
                      <button
                        className="circle"
                        aria-label={(one ? "Refine " : "Edit ") + item.name}
                        onClick={() => {
                          if (one) {
                            pick(i);
                            brush(i);
                          } else edit({ index: i, original: pieces[i] });
                        }}
                      >
                        <Pencil />
                      </button>
                    </div>
                  );
                })}
              </div>
              <button className="manual" onClick={manual}>
                <Plus />
                Cut out another piece
              </button>
              {!one && compatible && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={record}
                    onChange={() => setRecord(!record)}
                  />
                  Also save this outfit
                </label>
              )}
              {!one && !existing && scene && measure(scene) && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={mirror}
                    onChange={() => setMirror(!mirror)}
                  />
                  Use this photo in the mirror
                </label>
              )}
              <div className="reviewSubmit">
                <button
                  disabled={!included.length}
                  className="solid finish"
                  onClick={finish}
                >
                  {one
                    ? "Use cutout"
                    : "Add " +
                      included.length +
                      (included.length === 1 ? " piece" : " pieces") +
                      (queue.length ? " and continue" : "")}
                </button>
              </div>
              <small>
                Only the selected cutouts are saved. The original photo stays
                out of your wardrobe.
                {mirror &&
                  " The quick mirror layers clothes over this photo. Original clothes and accessories may still show."}
              </small>
            </fieldset>
          )}
        </div>
      </div>
      {preview !== null && (
        <PhotoPreview
          index={preview}
          source={source}
          pieces={pieces}
          chosen={one ? chosen : undefined}
          change={setPreview}
          toggle={toggle}
        />
      )}
    </div>
  );
}
