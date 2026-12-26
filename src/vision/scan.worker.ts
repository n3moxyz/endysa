import { env, InferenceSession, Tensor } from "onnxruntime-web/wasm";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { resolution } from "./labels";

env.wasm.numThreads = 1;
env.logLevel = "error";
let session: InferenceSession | undefined;
let foreground: InferenceSession | undefined;
function download(url: string, report: (n: number) => void) {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const req = new XMLHttpRequest();
    req.open("GET", url);
    req.responseType = "arraybuffer";
    req.onprogress = (e) => report(e.loaded);
    req.onerror = () => reject(Error("Model unavailable"));
    req.onload = () => {
      if (req.status !== 200 || !req.response?.byteLength) {
        reject(Error("Incomplete download"));
        return;
      }
      report(req.response.byteLength);
      resolve(req.response);
    };
    req.send();
  });
}
async function initialize(single = false) {
  // Include the WebAssembly engine in the progress and timeout checks on slow connections.
  const loaded = [0, 0];
  const path = single ? "/u2netp-309c8469.onnx" : "/schp-atr-4420d8db.onnx";
  const expected = single ? 4574861 : 69141996;
  const needEngine = !session && !foreground;
  const total = expected + (needEngine ? 14848850 : 0);
  let percent = -1;
  const track = (index: number) => (n: number) => {
    loaded[index] = n;
    const next = Math.min(
      99,
      Math.floor(((loaded[0] + loaded[1]) * 100) / total),
    );
    if (next <= percent) return;
    percent = next;
    self.postMessage({
      status:
        (single ? "Loading background remover" : "Loading clothing model") +
        " · " +
        percent +
        "%",
    });
  };
  const [weights, engine] = await Promise.all([
    download(path, track(0)),
    needEngine
      ? download(new URL(wasm, self.location.href).href, track(1))
      : null,
  ]);
  if (weights.byteLength !== expected) throw Error("Incomplete model");
  if (engine) env.wasm.wasmBinary = engine;
  self.postMessage({ status: "Starting photo analysis…" });
  return InferenceSession.create(new Uint8Array(weights), {
    executionProviders: ["wasm"],
    enableCpuMemArena: false,
  });
}

async function isolate(data: Uint8ClampedArray) {
  foreground ??= await initialize(true);
  self.postMessage({ status: "Separating the item…" });
  const n = 320 * 320;
  const input = new Float32Array(3 * n);
  let peak = 1;
  for (let i = 0; i < n; i++)
    peak = Math.max(peak, data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  const mean = [0.485, 0.456, 0.406],
    std = [0.229, 0.224, 0.225];
  for (let c = 0; c < 3; c++)
    for (let i = 0; i < n; i++)
      input[c * n + i] = (data[i * 4 + c] / peak - mean[c]) / std[c];
  const tensor = new Tensor("float32", input, [1, 3, 320, 320]);
  const key = foreground.outputNames[0];
  const output = (
    await foreground.run({ [foreground.inputNames[0]]: tensor }, [key])
  )[key];
  const mask = Uint8Array.from(output.data as Float32Array, (x) =>
    Math.round(Math.min(1, Math.max(0, (x - 0.16) / 0.68)) * 255),
  );
  output.dispose();
  tensor.dispose();
  self.postMessage({ mask });
}
self.onmessage = async ({
  data: { rgba: data, single },
}: MessageEvent<{ rgba: Uint8ClampedArray; single: boolean }>) => {
  try {
    if (single) {
      await isolate(data);
      return;
    }
    session ??= await initialize();
    self.postMessage({ status: "Finding clothes…" });
    // ATR expects a letterboxed BGR image with channel-wise normalization.
    const n = resolution ** 2,
      input = new Float32Array(3 * n);
    const mean = [0.406, 0.456, 0.485],
      std = [0.225, 0.224, 0.229];
    for (let c = 0; c < 3; c++)
      for (let i = 0; i < n; i++)
        input[c * n + i] = (data[i * 4 + 2 - c] / 255 - mean[c]) / std[c];
    const tensor = new Tensor("float32", input, [1, 3, resolution, resolution]);
    const { logits } = await session.run({ pixel_values: tensor }, ["logits"]);
    const scores = logits.data as Float32Array,
      mask = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      let label = 0;
      for (let c = 1; c < 18; c++)
        if (scores[i + c * n] > scores[i + label * n]) label = c;
      mask[i] = label;
    }
    logits.dispose();
    tensor.dispose();
    self.postMessage({ mask });
  } catch {
    self.postMessage({ error: true });
  }
};
