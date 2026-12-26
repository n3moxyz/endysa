import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Eraser, Undo2, Paintbrush, RotateCcw } from "lucide-react";
import { type Picture } from "./labels";
import { canvas } from "./scan";
import { cropPixels } from "./pieces";

export function makePhoto(photo: Picture, mask: Uint8Array) {
  const { width, height, data } = cropPixels(photo, mask);
  const ctx = canvas(width, height);
  const pixels = ctx.createImageData(width, height);
  pixels.data.set(data);
  ctx.putImageData(pixels, 0, 0);
  return ctx.canvas.toDataURL("image/webp", 0.96);
}
type Point = { x: number; y: number };
export function Brush({
  photo,
  original,
  apply,
  cancel,
  manual = false,
}: {
  photo: Picture;
  original: Uint8Array;
  apply: (mask: Uint8Array, src: string) => void;
  cancel: () => void;
  manual?: boolean;
}) {
  const { width, height } = photo;
  const ref = useRef<HTMLCanvasElement>(null);
  const [layer] = useState(() => canvas(width, height, true));
  const [painting, setPainting] = useState(manual);
  const [size, setSize] = useState(22);
  const [peek, setPeek] = useState(false);
  const [warning, setWarning] = useState("");
  const [count, setCount] = useState(0);
  const history = useRef<ImageData[]>([]);
  const prev = useRef<Point | null>(null);
  const [img] = useState(() => {
    const ctx = canvas(width, height);
    ctx.putImageData(photo as ImageData, 0, 0);
    return ctx.canvas;
  });
  function draw(isPreview = peek) {
    const ctx = ref.current!.getContext("2d")!;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(layer.canvas, 0, 0);
    if (!isPreview) {
      ctx.globalCompositeOperation = "destination-over";
      ctx.globalAlpha = 0.26;
      ctx.drawImage(img, 0, 0);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
  function reset() {
    const pixels = layer.createImageData(width, height);
    for (let i = 0; i < original.length; i++)
      pixels.data[4 * i + 3] = original[i];
    layer.putImageData(pixels, 0, 0);
    draw(false);
    setPeek(false);
    setWarning("");
  }
  useEffect(reset, [original]);
  function snapshot() {
    const steps = history.current;
    if (steps.length >= 8) steps.shift();
    steps.push(layer.getImageData(0, 0, width, height));
    setCount(steps.length);
  }
  function move(ev: PointerEvent<HTMLCanvasElement>, start = false) {
    if (peek || !ev.isPrimary) return;
    const bounds = ev.currentTarget.getBoundingClientRect();
    const x = ((ev.clientX - bounds.left) * width) / bounds.width,
      y = ((ev.clientY - bounds.top) * height) / bounds.height;
    if (start) {
      snapshot();
      setWarning("");
      ev.currentTarget.setPointerCapture(ev.pointerId);
      prev.current = { x, y };
    }
    if (!prev.current) return;
    layer.globalCompositeOperation = painting
      ? "source-over"
      : "destination-out";
    layer.lineCap = "round";
    layer.lineJoin = "round";
    layer.lineWidth = (size * width) / bounds.width;
    layer.beginPath();
    layer.moveTo(prev.current.x, prev.current.y);
    layer.lineTo(x + 0.001, y + 0.001);
    layer.stroke();
    prev.current = { x, y };
    draw();
  }
  function finish() {
    const pixels = layer.getImageData(0, 0, width, height).data;
    const mask = new Uint8Array(width * height);
    for (let i = 0; i < mask.length; i++) mask[i] = pixels[4 * i + 3];
    try {
      apply(mask, makePhoto(photo, mask));
    } catch {
      setWarning("Brush over the item you want to keep.");
    }
  }
  return (
    <div className="brush">
      <p>
        {manual
          ? "Brush over the piece you want to keep."
          : "Erase stray edges or brush the fabric back in."}
      </p>
      <div className="artboard">
        <canvas
          ref={ref}
          width={width}
          height={height}
          aria-label="Brush over the photo"
          onPointerDown={(e) => move(e, true)}
          onPointerMove={(e) => move(e)}
          onLostPointerCapture={() => (prev.current = null)}
          onPointerUp={() => (prev.current = null)}
          onPointerCancel={() => (prev.current = null)}
        />
      </div>
      <div className="brushTools">
        <button
          aria-pressed={!painting && !peek}
          onClick={() => {
            setPainting(false);
            setPeek(false);
            draw(false);
          }}
        >
          <Eraser />
          Erase
        </button>
        <button
          aria-pressed={painting && !peek}
          onClick={() => {
            setPainting(true);
            setPeek(false);
            draw(false);
          }}
        >
          <Paintbrush />
          {manual ? "Keep" : "Restore"}
        </button>
        <button
          aria-label="Undo brush stroke"
          className="circle"
          disabled={!count}
          onClick={() => {
            layer.putImageData(history.current.pop()!, 0, 0);
            setCount(history.current.length);
            draw();
          }}
        >
          <Undo2 />
        </button>
        <button
          aria-label="Reset cutout"
          className="circle"
          onClick={() => {
            snapshot();
            reset();
          }}
        >
          <RotateCcw />
        </button>
      </div>
      <label className="range">
        Brush size
        <input
          type="range"
          min={4}
          max={70}
          value={size}
          onChange={(e) => setSize(+e.target.value)}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={peek}
          onChange={() => {
            setPeek(!peek);
            draw(!peek);
          }}
        />
        Preview cutout
      </label>
      {warning && <p role="alert">{warning}</p>}
      <div className="actions">
        <button onClick={cancel} className="outline">
          Cancel
        </button>
        <button className="solid" onClick={finish}>
          Apply cutout
        </button>
      </div>
    </div>
  );
}
