import { useLayoutEffect, useRef } from "react";
import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import type { PieceDraft } from "./pieces";

type Props = {
  source: string;
  title?: string;
  pieces: PieceDraft[];
  index: number;
  chosen?: number;
  change: (index: number | null) => void;
  toggle: (index: number) => void;
};
export function PhotoPreview({
  source,
  title: sourceTitle = "Outfit photo",
  pieces,
  index,
  chosen,
  change,
  toggle,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const piece = pieces[index];
  const active =
    piece && (chosen === undefined ? piece.selected : chosen === index);
  const title = piece?.item.name ?? sourceTitle;
  const step = (n: number) =>
    change((index + n + pieces.length) % pieces.length);
  return (
    <dialog
      className="photoPreview"
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.stopPropagation();
        change(null);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === ref.current) change(null);
      }}
      onKeyDown={(e) => {
        if (!piece || pieces.length < 2) return;
        if (e.key === "ArrowLeft") step(-1);
        if (e.key === "ArrowRight") step(1);
      }}
    >
      <div className="inside">
        <div className="dialogHead">
          <h2 aria-live="polite">{title}</h2>
          <button
            className="circle"
            aria-label="Close photo preview"
            onClick={() => change(null)}
          >
            <X />
          </button>
        </div>
        <img src={piece?.item.photo ?? source} alt={title} />
        {piece && (
          <>
            {pieces.length > 1 && (
              <div className="pieceNavigation">
                <button
                  className="circle"
                  aria-label="Previous piece"
                  onClick={() => step(-1)}
                >
                  <ChevronLeft />
                </button>
                <span>
                  {index + 1} of {pieces.length}
                </span>
                <button
                  className="circle"
                  aria-label="Next piece"
                  onClick={() => step(1)}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
            <div className="actions">
              <button
                className="outline"
                aria-pressed={active}
                onClick={() => toggle(index)}
              >
                {active && <Check />}
                {chosen === undefined
                  ? active
                    ? "Included"
                    : "Include piece"
                  : active
                    ? "Selected"
                    : "Select piece"}
              </button>
              <button className="solid" onClick={() => change(null)}>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
