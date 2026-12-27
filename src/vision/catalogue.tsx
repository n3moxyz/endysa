import { useEffect, useRef, useState } from "react";
import { categories, slot, type Category } from "../model";
import { canvas, readPhoto } from "./scan";
import { dominantColor, newItem, type PieceDraft } from "./pieces";
import { makePhoto } from "./brush";

async function encode(source: string) {
  // Always re-encode the visible review image. Never send File, metadata or the queue.
  const photo = await readPhoto(source);
  const ctx = canvas(photo.width, photo.height);
  ctx.putImageData(photo as ImageData, 0, 0);
  return new Promise<Blob>((resolve, reject) =>
    ctx.canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error())),
      "image/jpeg",
      0.95,
    ),
  );
}

async function draft({
  category,
  png,
  webp,
}: {
  category: Category;
  png?: string;
  webp?: string;
}): Promise<PieceDraft> {
  const encoded = webp ?? png;
  if (
    !categories.includes(category) ||
    slot(category) === "extra" ||
    typeof encoded !== "string" ||
    encoded.length > 8500000
  )
    throw Error();
  const image = await readPhoto(
    (webp ? "data:image/webp;base64," : "data:image/png;base64,") + encoded,
  );
  const mask = new Uint8Array(image.width * image.height);
  let solid = 0,
    clear = 0;
  for (let i = 0; i < mask.length; i++) {
    mask[i] = image.data[i * 4 + 3];
    if (mask[i] > 200) solid++;
    if (mask[i] < 12) clear++;
  }
  if (solid < mask.length * 0.02 || clear < mask.length * 0.05) throw Error();
  const item = newItem(category, dominantColor(image, mask));
  return {
    image,
    mask,
    selected: true,
    item: { ...item, reconstructed: true, photo: makePhoto(image, mask) },
  };
}

type Props = {
  source: string;
  attempt: number;
  pieces: PieceDraft[];
  update: (pieces: PieceDraft[]) => void;
  cropped: boolean;
};
export function useCatalogue({
  source,
  attempt,
  pieces,
  update,
  cropped,
}: Props) {
  const [enabled, enable] = useState(false);
  const [stage, setStage] = useState<
    "local" | "confirm" | "waiting" | "catalogue"
  >("local");
  const [warning, warn] = useState("");
  const [alternate, swap] = useState<PieceDraft[]>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    setStage("local");
    swap(undefined);
    warn("");
    enable(false);
    if (!source) return;
    const controller = new AbortController();
    const signal = controller.signal;
    void fetch("/api/catalogue", { signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!signal.aborted) enable(data?.enabled === true);
      })
      .catch(() => {
        /* Static and offline builds keep local scanning. */
      });
    return () => {
      controller.abort();
      request.current?.abort();
      request.current = null;
    };
  }, [source, attempt]);

  function switchView(next: PieceDraft[], showCatalogue: boolean) {
    swap(pieces.filter((p) => slot(p.item.category) !== "extra"));
    update([
      ...next,
      ...pieces.filter((p) => slot(p.item.category) === "extra"),
    ]);
    setStage(showCatalogue ? "catalogue" : "local");
  }
  function cancel() {
    request.current?.abort();
    request.current = null;
    setStage("local");
  }
  async function send() {
    if (request.current || stage !== "confirm") return;
    setStage("waiting");
    const controller = (request.current = new AbortController());
    const { signal } = controller;
    try {
      const body = await encode(source);
      signal.throwIfAborted();
      const response = await fetch("/api/catalogue", {
        method: "POST",
        headers: { "X-Endysa-Consent": "this-photo" },
        body,
        signal,
        redirect: "error",
      });
      const result = await response.json();
      if (signal.aborted) return;
      if (!response.ok) {
        const messages: Record<string, string> = {
          group: "Crop around just one person and try again.",
          unclear: "Try a closer crop with the full garment in view.",
          busy: "Catalogue processing is busy. Please try again later.",
          unavailable:
            "OpenAI is unavailable. You can still use local cutouts.",
        };
        warn(
          messages[result.error] ??
            "Couldn’t create catalogue pieces. Try a clearer photo.",
        );
        setStage("local");
        return;
      }
      if (
        !Array.isArray(result.pieces) ||
        ![1, 2].includes(result.pieces.length)
      )
        throw Error();
      const next = await Promise.all<PieceDraft>(result.pieces.map(draft));
      if (!signal.aborted) switchView(next, true);
    } catch {
      if (!signal.aborted) {
        warn(
          "Couldn’t get clean catalogue pieces. Your local results are unchanged.",
        );
        setStage("local");
      }
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  const waiting = stage === "waiting";
  const panel =
    waiting || stage === "confirm" ? (
      <div className="catalogueConsent">
        {waiting ? (
          <>
            <h3 role="status">Creating catalogue pieces…</h3>
            <p>
              This can take a few minutes. Cancelling stops further requests.
              Work already sent may still incur charges.
            </p>
            <button className="outline" onClick={cancel}>
              Cancel reconstruction
            </button>
          </>
        ) : (
          <>
            <h3>Make catalogue pieces?</h3>
            <p>
              Send {cropped ? "only this crop" : "this photo"}, including any
              visible faces, to OpenAI to identify and recreate your clothes.
              API charges apply.
            </p>
            <p>
              Hidden details are estimates. You can compare the results before
              saving.
            </p>
            <div className="actions">
              <button className="outline" onClick={cancel}>
                Keep local
              </button>
              <button className="solid" onClick={send}>
                {cropped ? "Send crop" : "Send photo"}
              </button>
            </div>
          </>
        )}
      </div>
    ) : null;
  const active = stage === "catalogue";
  const controls = enabled ? (
    <div className="catalogueTools">
      {warning && <p role="alert">{warning}</p>}
      {alternate ? (
        <>
          <span>{active ? "AI catalogue" : "Local cutouts"}</span>
          <button
            className="textLink"
            onClick={() => switchView(alternate, !active)}
          >
            {active ? "Show local cutouts" : "Show catalogue"}
          </button>
        </>
      ) : (
        <button
          className="textLink"
          onClick={() => {
            warn("");
            setStage("confirm");
          }}
        >
          Create catalogue pieces with AI
        </button>
      )}
    </div>
  ) : null;
  return { waiting, panel, controls, active };
}
