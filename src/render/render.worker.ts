import { openGPU } from "./gpu";
import { Renderer } from "./tryon";
import { unpack, type RequestData } from "./tensors";

self.onmessage = async ({
  data,
}: MessageEvent<RequestData & { width: number; height: number }>) => {
  const { width, height, steps } = data;
  try {
    const gpu = await openGPU();
    try {
      await gpu.load((download) => self.postMessage({ download }));
      const renderer = new Renderer(gpu, width, height);
      try {
        const start = performance.now();
        const output = await renderer.render(data, (i) => {
          const elapsed = (performance.now() - start) / 1000;
          self.postMessage({
            step: i,
            total: steps,
            remaining: Math.ceil((elapsed * (steps - i)) / i),
          });
        });
        const pixels = unpack(output, width, height);
        self.postMessage({ pixels });
      } finally {
        renderer.dispose();
      }
    } finally {
      gpu.dispose();
    }
  } catch {
    self.postMessage({ error: true });
  }
};
