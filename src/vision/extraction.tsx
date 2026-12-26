import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  Crop as CropIcon,
  Pencil,
  Plus,
} from "lucide-react";
import { assemble, complete, ids, slot, type Item } from "../model";
import { localPhoto } from "../photos";
import { Crop } from "../crop";
import { ItemFields } from "../fields";
import { Brush, makePhoto } from "./brush";
import { bounds, type Scene } from "./labels";
import { measure } from "./fit";
import { analyze, isolateItem, sample, readPhoto } from "./scan";
import {
  dominantColor,
  newItem,
  suggest,
  titleFor,
  type PieceDraft,
} from "./pieces";
import { PhotoInput, Progress, nextPhoto } from "./input";

export type SavePieces = (
  items: Item[],
  asLook: boolean,
  portrait?: Scene,
  more?: boolean,
) => Promise<boolean>;
type Props = {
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
  const [editing, edit] = useState<number | null>(null);
  const [brushing, brush] = useState<number | null>(null);
  const [cropping, crop] = useState(false);
  const [record, setRecord] = useState(true);
  const [mirror, setMirror] = useState(false);
  const [saving, busy] = useState(false);
  const [queue, setQueue] = useState<File[]>([]);
  const [total, setTotal] = useState(1);
  const [skipped, setSkipped] = useState("");
  const [chosen, pick] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!source) return;
    setError("");
    setScene(undefined);
    setPieces([]);
    setMirror(false);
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
        if (!signal.aborted)
          setError(e instanceof Error ? e.message : "Try another photo.");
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
      const { original, remaining, skipped } = await nextPhoto(queue);
      setRemaining(remaining, skipped);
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
                  .filter((p) => p.selected)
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
        src={source}
        cancel={() => crop(false)}
        apply={(blob) => {
          crop(false);
          void localPhoto(blob)
            .then((photo) => {
              setSource(photo.original);
              retry((i) => i + 1);
            })
            .catch(() => setError("Try a larger crop."));
        }}
      />
    );
  if (brushing !== null && scene) {
    const part = pieces[brushing];
    return (
      <Brush
        photo={scene.photo}
        original={
          part?.mask ?? new Uint8Array(scene.photo.width * scene.photo.height)
        }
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
              dominantColor(scene.photo, mask),
            );
            setPieces([
              ...pieces,
              { item: { ...item, photo }, mask, selected: true },
            ]);
            pick(brushing);
            if (!one) edit(brushing);
          }
          brush(null);
        }}
      />
    );
  }
  if (editing !== null) {
    const { item } = pieces[editing];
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
              <img alt="Cutout preview" src={item.photo} />
              <button
                type="button"
                className="outline"
                onClick={() => brush(editing)}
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
                      i === editing ? { ...p, item: next } : p,
                    ),
                  );
                }}
              />
              <div className="actions">
                <button className="solid" disabled={!item.name.trim()}>
                  Done
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    );
  }
  return (
    <div ref={root} className="extraction">
      <button className="back" onClick={back} disabled={saving}>
        <ChevronLeft />
        {total > 1
          ? "Photo " + (total - queue.length) + " of " + total
          : existing
            ? "Back to mirror"
            : one
              ? "Back to item"
              : "Back to add item"}
      </button>
      {skipped && <p role="alert">{skipped}</p>}
      <div className="entry">
        <div className="scanPhoto">
          <img
            src={source || sample}
            alt={
              source
                ? "Outfit photo"
                : "Example outfit with a light blue blouse and navy skirt"
            }
          />
          {source && !status && (
            <div className="cropTools">
              <button onClick={() => crop(true)}>
                <CropIcon />
                Crop photo
              </button>
              {queue.length ? (
                <button disabled={saving} onClick={advance}>
                  Skip photo
                </button>
              ) : (
                !existing && (
                  <button onClick={replace}>
                    {initial ? "Change source" : "Change photo"}
                  </button>
                )
              )}
            </div>
          )}
        </div>
        <div className="review">
          {!source ? (
            <div className="intro">
              <h3>From an outfit photo</h3>
              <p>
                Choose one or more photos of outfits you wore. Review each photo
                and save the pieces you want.
              </p>
              <PhotoInput
                choose={setSource}
                queue={(files, skipped) => {
                  setRemaining(files, skipped);
                  setTotal(files.length + skipped + 1);
                }}
              />
              <button className="textLink" onClick={() => setSource(sample)}>
                Try the example photo
              </button>
              <small>
                Use a clear photo of one person. The first scan downloads about
                84 MB. Photos stay in this browser.
              </small>
            </div>
          ) : status ? (
            <Progress status={status} cancel={replace} single={single} />
          ) : error ? (
            <div className="intro">
              <h3>Check the photo</h3>
              <p role="alert">{error}</p>
              <div className="actions">
                <button className="outline" onClick={() => retry((i) => i + 1)}>
                  Try again
                </button>
                <button className="solid" onClick={manual}>
                  Cut out by hand
                </button>
              </div>
            </div>
          ) : pieces.length > 0 ? (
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
                  : "Select what to keep. Edit to refine the cutout or add details."}
              </p>
              <div className="found">
                {pieces.map(({ item, selected }, i) => {
                  const active = one ? chosen === i : selected;
                  return (
                    <div className="foundRow" key={item.id}>
                      <button
                        className="choosePiece"
                        aria-pressed={active}
                        aria-label={"Select " + item.name}
                        onClick={() =>
                          one
                            ? pick(i)
                            : setPieces(
                                pieces.map((p, j) =>
                                  j === i ? { ...p, selected: !p.selected } : p,
                                ),
                              )
                        }
                      >
                        <span className="pick">{active && <Check />}</span>
                        <span className="foundImage">
                          <img src={item.photo} alt="" />
                        </span>
                        <span>{item.name}</span>
                      </button>
                      <button
                        className="circle"
                        aria-label={(one ? "Refine " : "Edit ") + item.name}
                        onClick={() => {
                          if (one) {
                            pick(i);
                            brush(i);
                          } else edit(i);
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
              </small>
            </fieldset>
          ) : null}
        </div>
      </div>
    </div>
  );
}
