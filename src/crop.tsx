import { useRef, useState, type PointerEvent } from "react";

type Point = { x: number; y: number };
const clamp = (n: number) => Math.max(0, Math.min(1, n));
export function Crop({
  src,
  cancel,
  apply,
}: {
  src: string;
  cancel: () => void;
  apply: (photo: Blob) => void;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const start = useRef<Point | null>(null);
  const [box, setBox] = useState({
    left: 0.1,
    top: 0.1,
    width: 0.8,
    height: 0.8,
  });
  function point(e: PointerEvent) {
    const rect = ref.current!.getBoundingClientRect();
    return {
      x: clamp((e.clientX - rect.left) / rect.width),
      y: clamp((e.clientY - rect.top) / rect.height),
    };
  }
  function move(e: PointerEvent) {
    const a = start.current;
    if (!a) return;
    const b = point(e);
    setBox({
      left: Math.min(a.x, b.x),
      top: Math.min(a.y, b.y),
      width: Math.abs(b.x - a.x),
      height: Math.abs(b.y - a.y),
    });
  }
  function finish() {
    const img = ref.current!;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * box.width);
    canvas.height = Math.round(img.naturalHeight * box.height);
    canvas
      .getContext("2d")!
      .drawImage(
        img,
        -box.left * img.naturalWidth,
        -box.top * img.naturalHeight,
      );
    canvas.toBlob((blob) => {
      if (blob) apply(blob);
    }, "image/png");
  }
  return (
    <div className="crop">
      <p>Drag across the photo to frame the item.</p>
      <div
        className="frame"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = point(e);
        }}
        onPointerMove={move}
        onPointerUp={() => (start.current = null)}
        onPointerCancel={() => (start.current = null)}
      >
        <img ref={ref} alt="Crop preview" draggable={false} src={src} />
        <div
          style={{
            top: box.top * 100 + "%",
            left: box.left * 100 + "%",
            width: box.width * 100 + "%",
            height: box.height * 100 + "%",
          }}
        />
      </div>
      <div className="actions">
        <button type="button" className="outline" onClick={cancel}>
          Cancel
        </button>
        <button
          type="button"
          className="solid"
          disabled={box.width < 0.04 || box.height < 0.04}
          onClick={finish}
        >
          Apply crop
        </button>
      </div>
    </div>
  );
}
