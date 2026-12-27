import { Camera, ImagePlus, LoaderCircle } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import { localPhoto } from "../photos";

// Decode one file at a time. A bad photo must not block the rest of a selection.
export async function nextPhoto(files: File[]) {
  for (let i = 0; i < files.length; i++) {
    try {
      const { original } = await localPhoto(files[i]);
      return {
        original,
        file: files[i],
        remaining: files.slice(i + 1),
        skipped: i,
      };
    } catch (err) {
      if (files.length === 1) throw err;
    }
  }
  throw Error("Couldn’t read these photos. Try JPEG, PNG, HEIC or WebP.");
}
export function PhotoInput({
  choose,
  label = "Choose photo",
  queue,
}: {
  choose: (src: string) => void;
  label?: string;
  queue?: (files: File[], skipped: number, file: File) => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function change(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    setError("");
    setBusy(true);
    try {
      const { original, remaining, skipped, file } = await nextPhoto(files);
      queue?.(remaining, skipped, file);
      choose(original);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Choose another photo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="uploadRow">
        <label className="upload camera">
          <Camera />
          Take photo
          <input
            type="file"
            aria-label="Take photo"
            accept="image/*"
            capture="environment"
            disabled={busy}
            onChange={change}
          />
        </label>
        <label className="upload primaryUpload">
          {busy ? <LoaderCircle className="spin" /> : <ImagePlus />}
          {label}
          <input
            type="file"
            aria-label={label}
            accept="image/*"
            multiple={!!queue}
            disabled={busy}
            onChange={change}
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
export function Progress({
  status,
  cancel,
  single,
}: {
  status: string;
  cancel: () => void;
  single?: boolean;
}) {
  return (
    <div className="analysis">
      <div className="loading" role="status">
        <LoaderCircle className="spin" />
        {status}
      </div>
      <small>
        The first scan downloads about {single ? "19" : "84"} MB. Your photo
        stays in this browser.
      </small>
      <button className="textLink" onClick={cancel}>
        Cancel scan
      </button>
    </div>
  );
}
