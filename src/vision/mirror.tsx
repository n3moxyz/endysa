import { useEffect, useRef, useState, type TouchEvent } from "react";
import {
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Crop as CropIcon,
  Download,
  ScanLine,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { localPhoto } from "../photos";
import { type Item, type Slot } from "../model";
import { Crop } from "../crop";
import { PhotoInput, Progress } from "./input";
import { measure, neutral, type Adjust } from "./fit";
import { type Scene } from "./labels";
import { analyze, example } from "./scan";
import { drape, fabric, type Settings, type Fabric } from "./drape";
import { canRender, type RenderControl } from "../render/useRender";
export type { Settings } from "./drape";

export function Portrait({
  current,
  use,
  cancel,
  scan,
}: {
  current?: Scene;
  use: (scene?: Scene) => void;
  cancel: () => void;
  scan: () => void;
}) {
  const [src, setSource] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [crop, cropping] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function choose(src: string) {
    pending.current?.abort();
    setSource(src);
    const controller = (pending.current = new AbortController());
    const { signal } = controller;
    setError("");
    try {
      const scene = await analyze(src, signal, setStatus);
      if (!measure(scene))
        throw Error(
          "Show one person facing forward, with the head, waist and legs in view.",
        );
      if (!signal.aborted) use(scene);
    } catch (err) {
      if (!signal.aborted) {
        setError(err instanceof Error ? err.message : "Try a different photo.");
        setStatus("");
      }
    }
  }
  if (crop)
    return (
      <Crop
        src={src}
        cancel={() => cropping(false)}
        apply={(blob) => {
          cropping(false);
          void localPhoto(blob)
            .then((p) => choose(p.original))
            .catch(() => setError("Try a larger crop."));
        }}
      />
    );
  return (
    <div className="entry portrait">
      <div className="scanPhoto">
        <img
          src={src || current?.src || example}
          alt={src || current ? "Mirror photo" : "Example mirror photo"}
        />
        {error && (
          <div className="cropTools">
            <button onClick={() => cropping(true)}>
              <CropIcon />
              Crop photo
            </button>
          </div>
        )}
      </div>
      {status ? (
        <Progress status={status} cancel={cancel} />
      ) : (
        <div className="intro">
          <h3>{current ? "Mirror photo" : "See it on you"}</h3>
          <p>
            Choose a full-length photo facing the camera, with your arms
            slightly apart. A fitted sleeveless top and leggings work well.
          </p>
          {error && <p role="alert">{error}</p>}
          <PhotoInput
            choose={choose}
            label={current ? "Change photo" : "Choose photo"}
          />
          {current ? (
            <div className="portraitChoices">
              <button className="textLink" onClick={scan}>
                <ScanLine />
                Find pieces in this photo
              </button>
              <button className="textLink" onClick={() => use()}>
                Remove mirror photo
              </button>
            </div>
          ) : (
            <button className="textLink" onClick={() => choose(example)}>
              Try the example photo
            </button>
          )}
          <small>
            Your mirror photo stays in this tab until you remove it or reload.
            The first personal scan downloads about 84 MB.
          </small>
          <small>
            The quick preview layers clothes over your photo. The mirror may
            estimate fabric hidden by a bag or belt. Accessories appear
            separately. Detailed renders need a compatible computer. Neither
            preview predicts fit.
          </small>
        </div>
      )}
    </div>
  );
}

const sections = { top: "Top", bottom: "Bottom", dress: "One-piece" };
const sliders: { key: keyof Adjust; label: string; lo: number; hi: number }[] =
  [
    { key: "x", label: "Across", lo: -60, hi: 60 },
    { key: "y", label: "Up / down", lo: -70, hi: 70 },
    { key: "width", label: "Width", lo: 45, hi: 175 },
    { key: "height", label: "Length", lo: 45, hi: 175 },
  ];
type Props = {
  rendering: RenderControl;
  scene: Scene;
  pieces: (Item | undefined)[];
  slots: Slot[];
  move: (s: Slot, step: number) => void;
  disabled: (s: Slot) => boolean;
  fit: Settings;
  setFit: (next: Settings) => void;
  scan: () => void;
  isolate: (item: Item) => void;
};

export function Mirror({
  scene,
  rendering,
  pieces,
  slots,
  move,
  disabled,
  fit,
  setFit,
  scan,
  isolate,
}: Props) {
  const {
    status,
    clear,
    confirm,
    start: startRender,
    quick,
    setQuick,
  } = rendering;
  const detailed = status.photo && !quick ? status.photo : null;
  const ref = useRef<HTMLCanvasElement>(null);
  const start = useRef<{ x: number; y: number; s: Slot } | null>(null);
  const [before, compare] = useState(false);
  const [adjusting, adjust] = useState<Slot | null>(null);
  const [ready, show] = useState<Fabric[]>([]);
  const [missingItem, missing] = useState<Item>();
  const [message, note] = useState("");
  const [a, b] = pieces;
  const item = adjusting ? pieces[slots.indexOf(adjusting)] : undefined;
  const position = (item && fit[item.id]) || neutral;
  useEffect(() => {
    let active = true;
    compare(false);
    adjust(null);
    note("");
    show([]);
    missing(undefined);
    const selected = [a, b].filter((item): item is Item => !!item);
    void Promise.all(selected.map(fabric))
      .then((images) => {
        if (!active) return;
        const index = images.findIndex((i) => !i);
        if (index !== -1) missing(selected[index]);
        show(images.filter((f): f is Fabric => !!f));
      })
      .catch(() => {
        if (active) note("Couldn’t open that piece. Try another photo.");
      });
    return () => {
      active = false;
    };
  }, [a, b, scene]);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    if (detailed && !before) ctx.putImageData(detailed, 0, 0);
    else drape(scene, ctx, before ? [] : ready, fit);
  }, [scene, ready, fit, before, detailed]);
  function download() {
    ref.current?.toBlob((blob) => {
      if (!blob) {
        note("Couldn’t save this preview.");
        return;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "Endysa-look.png";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }, "image/png");
  }
  function begin(e: TouchEvent<HTMLDivElement>) {
    if (adjusting || before || e.touches.length !== 1) return;
    const rect = ref.current!.getBoundingClientRect(),
      t = e.touches[0];
    const waist = (measure(scene)!.waist * rect.height) / scene.photo.height;
    const s =
      slots.length === 1
        ? slots[0]
        : t.clientY - rect.top < waist
          ? "top"
          : "bottom";
    start.current = { x: t.clientX, y: t.clientY, s };
  }
  function end(e: TouchEvent<HTMLDivElement>) {
    const origin = start.current;
    start.current = null;
    if (!origin) return;
    const t = e.changedTouches[0],
      dx = t.clientX - origin.x,
      dy = t.clientY - origin.y;
    if (
      Math.abs(dx) > 44 &&
      Math.abs(dx) > Math.abs(dy) * 1.4 &&
      !disabled(origin.s)
    )
      move(origin.s, dx < 0 ? 1 : -1);
  }
  return (
    <div className={"mirror" + (item ? " adjusting" : "")}>
      <div
        className="reflect"
        onTouchStart={begin}
        onTouchEnd={end}
        onTouchCancel={() => (start.current = null)}
      >
        <canvas
          ref={ref}
          aria-label={before ? "Original photo" : "Virtual mirror preview"}
          width={scene.photo.width}
          height={scene.photo.height}
        />
        {!before &&
          !adjusting &&
          slots.map((s) => (
            <div className={"reflectArrows " + s} key={s}>
              <button
                className="circle arrow"
                disabled={disabled(s)}
                aria-label={"Previous " + s}
                onClick={() => move(s, -1)}
              >
                <ChevronLeft />
              </button>
              <button
                className="circle arrow"
                disabled={disabled(s)}
                aria-label={"Next " + s}
                onClick={() => move(s, 1)}
              >
                <ChevronRight />
              </button>
            </div>
          ))}
        {(before || detailed) && (
          <span className="compareLabel">
            {before
              ? "Original"
              : status.example
                ? "Rendered example"
                : "AI preview"}
          </span>
        )}
        {status.phase === "confirm" && (
          <section className="renderIntro" aria-label="Render this look">
            <h3>Detailed preview</h3>
            <p>
              Render the clothes on your photo in this browser. The model
              downloads 1.94 GB and can take several minutes to run.
            </p>
            <p>
              AI can change details like sleeve length or color. Check the
              result against your clothes. Accessories appear separately.
            </p>
            <div className="actions">
              <button className="outline" onClick={clear}>
                Cancel
              </button>
              <button
                className="solid"
                disabled={!ready.length}
                onClick={() => {
                  setQuick(false);
                  compare(false);
                  startRender(ready);
                }}
              >
                Render look
              </button>
            </div>
          </section>
        )}
      </div>
      {missingItem && (
        <div className="mirrorNote" role="status">
          <span>Cut out {missingItem.name} to try it on.</span>
          <button className="textLink" onClick={() => isolate(missingItem)}>
            Find pieces
          </button>
        </div>
      )}
      {message && (
        <div className="mirrorNote" role="status">
          {message}
          <button aria-label="Dismiss mirror notice" onClick={() => note("")}>
            <X />
          </button>
        </div>
      )}
      {status.phase === "error" && (
        <div className="mirrorNote" role="alert">
          {status.message}
          <button aria-label="Dismiss" onClick={clear}>
            <X />
          </button>
        </div>
      )}
      {status.phase === "busy" ? (
        <div key="progress" className="renderProgress">
          <div role="status">
            <span>{status.message}</span>
            <progress max={100} value={status.progress} />
          </div>
          <button aria-label="Cancel render" onClick={clear}>
            Cancel
          </button>
        </div>
      ) : item ? (
        <div className="fitTools">
          <div className="fitRow">
            {slots.map(
              (s, i) =>
                pieces[i] && (
                  <button
                    key={s}
                    aria-pressed={s === adjusting}
                    onClick={() => adjust(s)}
                  >
                    {sections[s]}
                  </button>
                ),
            )}
            {!item.sample && !item.cutout && (
              <button onClick={() => isolate(item)}>Cut out</button>
            )}
            <button onClick={() => setFit({ ...fit, [item.id]: neutral })}>
              Reset
            </button>
            <button onClick={() => adjust(null)}>
              <Check />
              Done
            </button>
          </div>
          <div className="fitSliders">
            {sliders.map(({ key, label, lo, hi }) => (
              <label key={key} className="range">
                {label}
                <input
                  type="range"
                  min={lo}
                  max={hi}
                  value={position[key]}
                  onChange={(e) =>
                    setFit({
                      ...fit,
                      [item.id]: { ...position, [key]: +e.target.value },
                    })
                  }
                />
              </label>
            ))}
          </div>
        </div>
      ) : (
        <div
          key="actions"
          className="mirrorTools"
          inert={status.phase === "confirm"}
        >
          <button aria-pressed={before} onClick={() => compare(!before)}>
            <ArrowLeftRight />
            {before ? "Show look" : "Compare"}
          </button>
          {!detailed &&
            (ready.length ? (
              <button
                disabled={before}
                onClick={() =>
                  adjust(
                    slots[pieces.findIndex((p) => p?.id === ready[0].item.id)],
                  )
                }
              >
                <SlidersHorizontal />
                Adjust
              </button>
            ) : (
              !missingItem &&
              !a &&
              !b && (
                <button onClick={scan}>
                  <ScanLine />
                  Find pieces
                </button>
              )
            ))}
          {status.photo ? (
            <button
              disabled={before}
              className="renderLink"
              onClick={() => setQuick(!quick)}
            >
              {quick
                ? status.example
                  ? "Rendered"
                  : "AI preview"
                : "Quick preview"}
            </button>
          ) : (
            canRender() &&
            !!ready.length &&
            ready.length === pieces.filter(Boolean).length && (
              <button
                disabled={before}
                className="renderLink"
                onClick={confirm}
              >
                Render
              </button>
            )
          )}
          <button
            className="circle"
            disabled={before || !ready.length}
            aria-label="Download mirror preview"
            onClick={download}
          >
            <Download />
          </button>
        </div>
      )}
    </div>
  );
}
