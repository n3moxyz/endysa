import "./crop.css";
import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { RotateCcw, Minus, Plus } from "lucide-react";
import {
  project,
  reframe,
  resize,
  zoom,
  type Box,
  type Point,
} from "./crop-geometry";

const handles = {
  nw: "top left",
  n: "top",
  ne: "top right",
  w: "left",
  e: "right",
  sw: "bottom left",
  s: "bottom",
  se: "bottom right",
};
function gesture(points: Map<number, Point>) {
  const [a, b = a] = points.values();
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}
export function Crop({
  src,
  cancel,
  apply,
  initial,
  person = false,
}: {
  src: string;
  cancel: () => void;
  apply: (photo: Blob, box: Box, region: Box) => void;
  initial?: Box;
  person?: boolean;
}) {
  const stage = useRef<HTMLDivElement>(null),
    image = useRef<HTMLImageElement>(null),
    frame = useRef<HTMLDivElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const bounds = useRef<Box>({ x: 0, y: 0, width: 0, height: 0 });
  const box = useRef(bounds.current);
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<{
    start: Box;
    edge: string;
    touch: ReturnType<typeof gesture>;
    view: ReturnType<typeof project>;
  } | null>(null);
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  // Direct style updates keep pointer tracking independent of React renders.
  function draw(next: Box, fixed?: ReturnType<typeof project>) {
    const el = stage.current!;
    if (!next.width || !el.clientWidth) return;
    box.current = next;
    const view =
      fixed ??
      project(next, { width: el.clientWidth, height: el.clientHeight });
    const { scale, x, y } = view;
    image.current!.style.transform =
      "translate(" +
      (x - next.x * scale) +
      "px," +
      (y - next.y * scale) +
      "px) scale(" +
      scale +
      ")";
    Object.assign(frame.current!.style, {
      left: x + "px",
      top: y + "px",
      width: next.width * scale + "px",
      height: next.height * scale + "px",
    });
    range.current!.value = String(zoom(next, bounds.current));
  }
  useLayoutEffect(() => {
    const dialog = stage.current!.closest("dialog");
    dialog?.scrollTo(0, 0);
    frame.current?.focus({ preventScroll: true });
    const observer = new ResizeObserver(() => draw(box.current));
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    // Escape cancels this crop, without dismissing the underlying item editor.
    const dialog = stage.current!.closest("dialog");
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (!busy) cancel();
    }
    dialog?.addEventListener("keydown", escape);
    return () => dialog?.removeEventListener("keydown", escape);
  }, [busy, cancel]);
  function begin(edge = "") {
    const el = stage.current!,
      start = box.current;
    drag.current = {
      start,
      edge,
      touch: gesture(pointers.current),
      view: project(start, { width: el.clientWidth, height: el.clientHeight }),
    };
  }
  function point(e: PointerEvent) {
    const rect = stage.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, point(e));
    const now = gesture(pointers.current);
    const { start, edge, touch, view } = d;
    const { scale, x, y } = view;
    if (edge) {
      const next = resize(
        start,
        bounds.current,
        edge,
        (now.x - touch.x) / scale,
        (now.y - touch.y) / scale,
        scale,
      );
      draw(next, {
        scale,
        x: x + (next.x - start.x) * scale,
        y: y + (next.y - start.y) * scale,
      });
    } else {
      const local = (p: Point) => ({
        x: (p.x - x) / scale,
        y: (p.y - y) / scale,
      });
      draw(
        reframe(
          start,
          bounds.current,
          local(touch),
          local(now),
          now.distance / touch.distance,
        ),
      );
    }
  }
  function end(e: PointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return;
    draw(box.current);
    if (pointers.current.size) begin();
    else drag.current = null;
  }
  function magnify(factor: number) {
    const current = box.current;
    const center = { x: current.width / 2, y: current.height / 2 };
    draw(reframe(current, bounds.current, center, center, factor));
  }
  function finish() {
    const selected = box.current;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(selected.width));
    canvas.height = Math.max(1, Math.round(selected.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setError("Couldn’t crop this photo. Try a smaller photo.");
      return;
    }
    setBusy(true);
    ctx.drawImage(
      image.current!,
      selected.x,
      selected.y,
      selected.width,
      selected.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    canvas.toBlob((blob) => {
      if (blob) {
        if (!image.current) return;
        const { naturalWidth: w, naturalHeight: h } = image.current;
        apply(blob, selected, {
          x: selected.x / w,
          y: selected.y / h,
          width: selected.width / w,
          height: selected.height / h,
        });
      } else {
        setError("Couldn’t crop this photo. Try a larger area.");
        setBusy(false);
      }
    }, "image/png");
  }
  return (
    <div className="crop">
      <div className="cropTitle">
        <h2>{person ? "Frame one person" : "Crop photo"}</h2>
        <button
          type="button"
          disabled={!ready}
          onClick={() => draw(bounds.current)}
        >
          <RotateCcw />
          Reset
        </button>
      </div>
      <p>
        Drag a corner or edge to crop. Pinch to zoom, then drag to reposition.
      </p>
      <div
        className="cropStage"
        ref={stage}
        onPointerDown={(e) => {
          if (!ready || busy || e.button !== 0 || pointers.current.size >= 2)
            return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, point(e));
          const edge = (e.target as HTMLElement).closest<HTMLElement>(
            "[data-edge]",
          )?.dataset.edge;
          if (pointers.current.size === 2) draw(box.current);
          begin(pointers.current.size === 1 ? edge : "");
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        <img
          src={src}
          alt="Crop preview"
          draggable={false}
          ref={image}
          onLoad={(e) => {
            const img = e.currentTarget;
            bounds.current = {
              x: 0,
              y: 0,
              width: img.naturalWidth,
              height: img.naturalHeight,
            };
            draw(initial ?? bounds.current);
            setReady(true);
          }}
          onError={() => setError("Couldn’t open this photo.")}
        />
        <div
          className="cropBox"
          ref={frame}
          tabIndex={0}
          role="group"
          aria-label="Move photo with arrow keys"
          onKeyDown={(e) => {
            if (!ready || !e.key.startsWith("Arrow")) return;
            e.preventDefault();
            const el = stage.current!,
              current = box.current;
            const { scale } = project(current, {
              width: el.clientWidth,
              height: el.clientHeight,
            });
            const step = (e.shiftKey ? 16 : 4) / scale;
            const dx =
              e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
            const dy =
              e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0;
            const edge = (e.target as HTMLElement).dataset.edge;
            draw(
              edge
                ? resize(current, bounds.current, edge, dx, dy, scale)
                : reframe(
                    current,
                    bounds.current,
                    { x: 0, y: 0 },
                    { x: dx, y: dy },
                    1,
                  ),
            );
          }}
        >
          {Object.entries(handles).map(([dir, label]) => (
            <button
              type="button"
              key={dir}
              className={"handle " + dir}
              data-edge={dir}
              aria-label={"Adjust " + label + " with arrow keys"}
            />
          ))}
        </div>
      </div>
      <div className="zoomRow">
        <button
          type="button"
          disabled={!ready}
          aria-label="Zoom out"
          onClick={() => magnify(0.8)}
        >
          <Minus />
        </button>
        <input
          aria-label="Zoom"
          ref={range}
          type="range"
          min={1}
          max={10}
          step={0.01}
          defaultValue={1}
          disabled={!ready}
          onChange={(e) =>
            magnify(Number(e.target.value) / zoom(box.current, bounds.current))
          }
        />
        <button
          type="button"
          disabled={!ready}
          aria-label="Zoom in"
          onClick={() => magnify(1.25)}
        >
          <Plus />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button
          type="button"
          className="outline"
          disabled={busy}
          onClick={cancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="solid"
          disabled={!ready || busy}
          onClick={finish}
        >
          Apply crop
        </button>
      </div>
    </div>
  );
}
