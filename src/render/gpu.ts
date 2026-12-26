type Shard = {
  name: string;
  length: number;
  sha: string;
  entries: [string, number][];
};
export type Binding = GPUBuffer | GPUBufferBinding;
export const weightsPath = "/mirror-d6cd3828-1/";
export function region(
  buffer: GPUBuffer,
  offset: number,
  size?: number,
): GPUBufferBinding {
  return { buffer, offset, size };
}
export async function openGPU() {
  const adapter = await navigator.gpu?.requestAdapter({
    powerPreference: "high-performance",
  });
  if (!adapter?.features.has("shader-f16"))
    throw Error("No half-precision GPU");
  return new GPU(
    await adapter.requestDevice({ requiredFeatures: ["shader-f16"] }),
  );
}

export class GPU {
  device: GPUDevice;
  private pipelines = new Map<string, GPUComputePipeline>();
  private weights = new Map<string, GPUBuffer>();
  private encoder?: GPUCommandEncoder;
  private pass?: GPUComputePassEncoder;
  private error = "";
  constructor(device: GPUDevice) {
    this.device = device;
    device.addEventListener("uncapturederror", (e) => {
      if (!this.error) this.error = e.error.message;
    });
    void device.lost.then(() => {
      this.error = "Graphics device was disconnected.";
    });
  }
  private check() {
    if (this.error) throw Error(this.error);
  }
  buffer(bytes: number, label?: string) {
    return this.device.createBuffer({
      label,
      size: bytes,
      usage:
        GPUBufferUsage.STORAGE |
        GPUBufferUsage.COPY_DST |
        GPUBufferUsage.COPY_SRC,
    });
  }
  write(data: ArrayBufferView<ArrayBuffer>, label?: string) {
    const b = this.buffer(data.byteLength, label);
    this.device.queue.writeBuffer(b, 0, data);
    return b;
  }
  async load(status: (percent: number) => void) {
    if (this.weights.size) return;
    const index = await fetch(weightsPath + "index.json");
    if (!index.ok) throw Error("Model is unavailable.");
    const files: Shard[] = await index.json();
    const total = files.reduce((n, f) => n + f.length, 0);
    let loaded = 0;
    // Check the weights before they enter GPU memory. Do not retain a second copy on the CPU.
    async function read(file: Shard) {
      const response = await fetch(weightsPath + file.name);
      if (!response.ok) throw Error("Model download failed.");
      const data = await response.arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", data);
      const hash = Array.from(new Uint8Array(digest), (v) =>
        v.toString(16).padStart(2, "0"),
      ).join("");
      if (hash !== file.sha || data.byteLength !== file.length)
        throw Error("Incomplete model download.");
      return data;
    }
    let next = read(files[0]);
    for (let n = 0; n < files.length; n++) {
      const file = files[n],
        data = await next;
      if (n + 1 < files.length) next = read(files[n + 1]);
      let start = 0;
      for (const [name, length] of file.entries) {
        this.weights.set(
          name,
          this.write(new Uint8Array(data, start, length), name),
        );
        start += length;
      }
      loaded += data.byteLength;
      status(Math.floor((loaded / total) * 100));
      this.check();
    }
    await this.sync();
  }
  weight(key: string) {
    const value = this.weights.get(key);
    if (!value) throw Error("Missing tensor " + key);
    return value;
  }
  run(src: string, buffers: Binding[], x: number, y = 1, z = 1) {
    this.check();
    let pipeline = this.pipelines.get(src);
    if (!pipeline) {
      const module = this.device.createShaderModule({
        code: "enable f16;\n" + src,
      });
      pipeline = this.device.createComputePipeline({
        layout: "auto",
        compute: { module, entryPoint: "main" },
      });
      this.pipelines.set(src, pipeline);
    }
    const bind = this.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: buffers.map((b, binding) => ({
        binding,
        resource: "buffer" in b ? b : region(b, 0),
      })),
    });
    this.encoder ??= this.device.createCommandEncoder();
    this.pass ??= this.encoder.beginComputePass();
    this.pass.setPipeline(pipeline);
    this.pass.setBindGroup(0, bind);
    this.pass.dispatchWorkgroups(x, y, z);
  }
  submit() {
    if (this.encoder) {
      this.pass!.end();
      this.device.queue.submit([this.encoder.finish()]);
      this.pass = undefined;
      this.encoder = undefined;
    }
  }
  async sync() {
    this.submit();
    await this.device.queue.onSubmittedWorkDone();
    this.check();
  }
  async read(buffer: GPUBuffer, bytes = buffer.size, offset = 0) {
    this.submit();
    const result = this.device.createBuffer({
      size: bytes,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const cmd = this.device.createCommandEncoder();
    cmd.copyBufferToBuffer(buffer, offset, result, 0, bytes);
    this.device.queue.submit([cmd.finish()]);
    await result.mapAsync(GPUMapMode.READ);
    try {
      this.check();
      return result.getMappedRange().slice(0);
    } finally {
      result.unmap();
      result.destroy();
    }
  }
  dispose() {
    this.weights.clear();
    this.pipelines.clear();
    this.device.destroy();
  }
}
