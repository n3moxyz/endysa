import { useLayoutEffect, useRef, useState } from "react";
import type { Scene } from "../vision/labels";
import { example, readPhoto } from "../vision/scan";
import { headEnd } from "../vision/fit";
import type { Fabric } from "../vision/drape";
import type { Item } from "../model";
import { weightsPath } from "./gpu";
import { inputs, width, height, resizeResult, composite } from "./compose";

type Status = {
  phase: "idle" | "confirm" | "busy" | "done" | "error";
  message?: string;
  progress?: number;
  photo?: ImageData;
  example?: boolean;
};
const idle: Status = { phase: "idle" };
const failed: Status = {
  phase: "error",
  message:
    "Couldn’t finish this render. Close other tabs or try a different outfit. The quick preview is still available.",
};
const unsupported: Status = {
  phase: "error",
  message:
    "Detailed previews need a computer with WebGPU and enough graphics memory. You can still adjust the quick preview here.",
};
export function canRender() {
  const mobile =
    matchMedia("(pointer: coarse)").matches ||
    (navigator.maxTouchPoints > 0 &&
      Math.min(screen.width, screen.height) < 1000);
  const device = navigator as Navigator & { deviceMemory?: number };
  return (
    !!navigator.gpu &&
    !mobile &&
    (device.deviceMemory === undefined || device.deviceMemory >= 8)
  );
}

// Two previously rendered outfits for the fictional portrait only. A file upload
// always gets fresh analysis, even when a user selects a copy of a bundled photo.
function exampleLook(scene: Scene, a?: Item, b?: Item) {
  if (scene.src !== example || !a?.sample || !b?.sample) return;
  if (
    a.photo === "/pieces/studio-0.webp" &&
    a.category === "Vest" &&
    b.photo === "/pieces/studio-5.webp" &&
    b.category === "Pants"
  )
    return "/linen-look.webp";
  if (
    a.photo === "/pieces/studio-2.webp" &&
    a.category === "Shirt" &&
    b.photo === "/pieces/studio-4.webp" &&
    b.category === "Skirt"
  )
    return "/silk-look.webp";
}

export function useRender(scene?: Scene, a?: Item, b?: Item) {
  const [status, set] = useState<Status>(idle);
  const [quick, setQuick] = useState(false);
  const task = useRef<Worker | null>(null);
  const timer = useRef(0);
  const generation = useRef(0);
  function cleanup() {
    generation.current++;
    window.clearTimeout(timer.current);
    task.current?.terminate();
    task.current = null;
  }
  function clear() {
    cleanup();
    set(idle);
  }
  useLayoutEffect(() => {
    clear();
    setQuick(false);
    const token = generation.current;
    const file = scene && exampleLook(scene, a, b);
    if (scene && file) {
      void readPhoto(file)
        .then((image) => {
          if (
            token !== generation.current ||
            image.width !== scene.photo.width ||
            image.height !== scene.photo.height
          )
            return;
          // Keep the original face pixels even after WebP compression.
          const y = headEnd(scene);
          image.data.set(
            scene.photo.data.subarray(0, 4 * image.width * Math.max(0, y)),
          );
          set({ phase: "done", photo: image as ImageData, example: true });
        })
        .catch(() => {}); // A missing example should leave the quick preview usable.
    }
    return cleanup;
  }, [scene, a, b]);
  async function confirm() {
    const token = ++generation.current;
    set({ phase: "busy", message: "Checking this device…" });
    try {
      const adapter = canRender()
        ? await navigator.gpu.requestAdapter({
            powerPreference: "high-performance",
          })
        : null;
      if (token !== generation.current) return;
      if (!adapter?.features.has("shader-f16")) {
        set(unsupported);
        return;
      }
      const index = await fetch(weightsPath + "index.json", { method: "HEAD" });
      if (token !== generation.current) return;
      if (!index.ok) {
        set({
          phase: "error",
          message:
            "The detailed model is unavailable on this preview. You can still adjust the quick preview.",
        });
        return;
      }
      set({ phase: "confirm" });
    } catch {
      if (token === generation.current) set(unsupported);
    }
  }
  function start(items: Fabric[]) {
    if (!scene || !items.length) return;
    cleanup();
    const token = generation.current;
    function finish(result: Status) {
      if (token !== generation.current) return;
      cleanup();
      set(result);
    }
    function watch() {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => finish(failed), 180000);
    }
    set({ phase: "busy", progress: 0, message: "Loading detailed model…" });
    try {
      const request = inputs(scene, items);
      const worker = (task.current = new Worker(
        new URL("./render.worker.ts", import.meta.url),
        { type: "module" },
      ));
      watch();
      worker.onerror = () => finish(failed);
      worker.onmessage = ({ data }) => {
        if (token !== generation.current) return;
        watch();
        if (data.pixels) {
          try {
            const image = resizeResult(scene, data.pixels);
            finish({ phase: "done", photo: composite(scene, image, items) });
          } catch {
            finish(failed);
          }
        } else if (data.step) {
          const minutes = Math.ceil(data.remaining / 60);
          const wait =
            data.remaining > 60
              ? "About " + minutes + " min left"
              : data.remaining > 8
                ? "About " + data.remaining + " sec left"
                : "Finishing…";
          set({
            phase: "busy",
            progress: (100 * data.step) / data.total,
            message:
              "Rendering " + data.step + " of " + data.total + " · " + wait,
          });
        } else if (data.download !== undefined) {
          set({
            phase: "busy",
            progress: data.download,
            message:
              data.download === 100
                ? "Starting render…"
                : "Loading detailed model · " + data.download + "%",
          });
        } else finish(failed);
      };
      worker.postMessage({ ...request, width, height }, [
        request.photo.buffer,
        request.garment.buffer,
      ]);
    } catch {
      finish(failed);
    }
  }
  return { status, confirm, start, clear, quick, setQuick };
}
export type RenderControl = ReturnType<typeof useRender>;
