// WebGPU implementation of the FASHN VTON v1.5 forward pass (Apache-2.0).
// See THIRD_PARTY.md for the upstream model, changes and notices.
import { GPU, region, type Binding } from "./gpu";
import { bind, linear, product, vector } from "./linear";
import {
  activation,
  addClass,
  combine,
  gatedAdd,
  normalize,
  positionTable,
  softmax,
  splitHeads,
} from "./layers";
import { schedule, timing, noise, type RequestData } from "./tensors";

const dataWidth = 1280;
const block = 3840;
const headSize = 128;
const modWidth = 1280 * 4;
const hiddenRow = 1280 * 4;
const halfRow = 1280 * 2;

export class Renderer {
  private g: GPU;
  private n: number;
  private state: GPUBuffer;
  private norm: GPUBuffer;
  private hidden: GPUBuffer;
  private combined: GPUBuffer;
  private mixed: GPUBuffer;
  private qkv: GPUBuffer[];
  private attn: GPUBuffer;
  private logits: GPUBuffer;
  private angles: GPUBuffer;
  private condition: GPUBuffer;
  private garment: GPUBuffer;
  private input: GPUBuffer;
  private mods: GPUBuffer[];
  private vec: GPUBuffer;
  private t: GPUBuffer;
  private time: GPUBuffer;
  private velocities: GPUBuffer[];
  private pixels: GPUBuffer;
  private groupSize: number;
  private buffers: GPUBuffer[] = [];
  constructor(g: GPU, width: number, height: number) {
    this.g = g;
    const n = (this.n = (width * height) / 144);
    if (width % 12 || height % 12 || n % 16 || n > 3456)
      throw Error("Invalid try-on input shape.");
    const alloc = (size: number, label: string) => {
      const buf = g.buffer(size, label);
      this.buffers.push(buf);
      return buf;
    };
    this.state = alloc(2 * n * hiddenRow, "hidden states");
    this.norm = alloc(2 * n * halfRow, "modulated input");
    this.hidden = alloc(2 * n * hiddenRow, "residual");
    this.mixed = alloc(2 * n * 8960 * 2, "projections");
    this.combined = alloc(2 * n * 6400 * 2, "joint projection");
    this.qkv = ["Q", "K", "V"].map((name) => alloc(2 * n * halfRow, name));
    this.attn = alloc(2 * n * halfRow, "attention");
    this.groupSize = n <= 1152 ? 10 : n <= 1792 ? 5 : n <= 2688 ? 2 : 1;
    this.logits = alloc(this.groupSize * 2 * n * 2 * n * 2, "attention scores");
    const table = positionTable(height / 12, width / 12);
    this.angles = alloc(table.byteLength * 2, "rotary frequencies");
    g.device.queue.writeBuffer(this.angles, 0, table);
    g.device.queue.writeBuffer(this.angles, table.byteLength, table);
    this.condition = alloc(n * 576 * 4, "photo and pose");
    this.garment = alloc(n * 576 * 4, "flat lay");
    this.input = alloc(n * 1008 * 2, "input patches");
    this.mods = [0, 1].map((i) => alloc(6 * modWidth, "modulation " + i));
    this.vec = alloc(modWidth, "condition vector");
    this.t = alloc(256 * 4, "timestep");
    this.time = alloc(modWidth, "time");
    this.velocities = [0, 1].map((i) => alloc(n * 432 * 4, "velocity " + i));
    this.pixels = alloc(n * 432 * 4, "latents");
  }
  dispose() {
    for (const buffer of this.buffers) buffer.destroy();
    this.buffers = [];
  }
  private attend(rows: number, single: boolean) {
    const g = this.g,
      [q, k, v] = this.qkv;
    const size = rows * headSize * 2;
    for (let head = 0; head < 10; head += this.groupSize) {
      const part = (buf: GPUBuffer) =>
        region(buf, head * size, this.groupSize * size);
      product(
        g,
        part(q),
        part(k),
        this.logits,
        rows,
        headSize,
        rows,
        undefined,
        false,
        this.groupSize,
      );
      softmax(g, this.logits, rows, this.groupSize);
      product(
        g,
        this.logits,
        part(v),
        part(this.attn),
        rows,
        rows,
        headSize,
        undefined,
        false,
        this.groupSize,
      );
    }
    combine(g, this.attn, this.mixed, this.combined, rows, single);
  }
  private single(key: string, state: Binding, rows: number) {
    const g = this.g,
      mod = this.mods[0];
    vector(g, this.vec, key + ".modulation.lin", mod, dataWidth, block, true);
    normalize(g, state, mod, this.norm, rows);
    linear(g, this.norm, key + ".linear1", this.mixed, rows, 1280, 8960);
    splitHeads(
      g,
      this.mixed,
      key + ".norm",
      this.angles,
      this.qkv,
      rows,
      rows,
      0,
      true,
    );
    this.attend(rows, true);
    linear(
      g,
      this.combined,
      key + ".linear2",
      this.hidden,
      rows,
      6400,
      1280,
      true,
    );
    gatedAdd(g, state, region(mod, 2 * modWidth), this.hidden, rows);
  }
  private double(key: string) {
    const g = this.g,
      n = this.n;
    const streams = ["txt", "img"].map((name, i) => ({
      name: key + "." + name,
      mod: this.mods[i],
      start: i * n,
      state: region(this.state, i * n * hiddenRow, n * hiddenRow),
    }));
    for (const { name, state, mod, start } of streams) {
      vector(g, this.vec, name + "_mod.lin", mod, 1280, 7680, true);
      normalize(g, state, mod, this.norm, n);
      linear(g, this.norm, name + "_attn.qkv", this.mixed, n, 1280, 3840);
      splitHeads(
        g,
        this.mixed,
        name + "_attn.norm",
        this.angles,
        this.qkv,
        n,
        n * 2,
        start,
        false,
      );
    }
    this.attend(n * 2, false);
    for (const { name, state, mod, start } of streams) {
      linear(
        g,
        region(this.combined, start * halfRow),
        name + "_attn.proj",
        this.hidden,
        n,
        1280,
        1280,
        true,
      );
      gatedAdd(g, state, region(mod, 2 * modWidth), this.hidden, n);
      normalize(g, state, region(mod, 3 * modWidth), this.norm, n);
      linear(g, this.norm, name + "_mlp.0", this.mixed, n, 1280, 5120);
      activation(g, this.mixed, n);
      linear(g, this.mixed, name + "_mlp.2", this.hidden, n, 5120, 1280, true);
      gatedAdd(g, state, region(mod, 5 * modWidth), this.hidden, n);
    }
  }
  private patches(condition: boolean) {
    const g = this.g,
      n = this.n;
    const src =
      bind(0, "x", "vec4f") +
      bind(1, "person", "vec4f") +
      bind(2, "garment", "vec4f") +
      bind(3, "input", "vec4h", true) +
      bind(4, "clothing", "vec4h", true) +
      `
      @compute @workgroup_size(128)
      fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index)t:u32){
        let row=group.x;
        if(t<108u){input[row*252+t]=vec4h(x[row*108+t]);}
        for(var i=t;i<144;i+=128){
          let a=row*144+i;
          input[row*252+108+i]=vec4h(person[a])*${condition ? "1.0h" : "0.0h"};
          clothing[a]=vec4h(garment[a])*${condition ? "1.0h" : "0.0h"};
        }
      }`;
    g.run(
      src,
      [this.pixels, this.condition, this.garment, this.input, this.norm],
      n,
    );
    const img = region(this.state, n * hiddenRow, n * hiddenRow);
    linear(g, this.input, "x_embedder.proj", img, n, 1008, 1280, true);
    linear(
      g,
      this.norm,
      "garment_embedder.proj",
      region(this.state, 0, n * hiddenRow),
      n,
      576,
      1280,
      true,
    );
    return img;
  }
  private async predict(t: number, label: number) {
    const g = this.g,
      n = this.n;
    const img = this.patches(label > 0);
    g.device.queue.writeBuffer(this.t, 0, timing(t));
    vector(g, this.t, "t_embedder.mlp.in_layer", this.time, 256, 1280, false);
    vector(
      g,
      this.time,
      "t_embedder.mlp.out_layer",
      this.vec,
      1280,
      1280,
      true,
    );
    addClass(g, this.vec, label);
    for (let i = 0; i < 4; i++) this.single("x_patch_mixer." + i, img, n);
    await g.sync();
    for (let i = 0; i < 8; i++) {
      this.double("double_blocks." + i);
      if (i % 2 === 1) await g.sync();
    }
    for (let i = 0; i < 16; i++) {
      this.single("single_blocks." + i, this.state, n * 2);
      if (i % 2 === 1) await g.sync();
    }
    vector(
      g,
      this.vec,
      "final_layer.adaLN_modulation.1",
      this.mods[0],
      1280,
      2560,
      true,
    );
    normalize(g, img, this.mods[0], this.norm, n);
    linear(
      g,
      this.norm,
      "final_layer.linear",
      this.velocities[label ? 0 : 1],
      n,
      1280,
      432,
      true,
    );
    await g.sync();
  }
  private update(dt: number, guidance: number) {
    const g = this.g;
    const src =
      bind(0, "x", "vec4f", true) +
      bind(1, "conditioned", "vec4f") +
      bind(2, "unconditioned", "vec4f") +
      bind(3, "params", "f32") +
      `
    @compute @workgroup_size(64)
    fn main(@builtin(global_invocation_id)id:vec3u){
      let i=id.x;
      let delta=conditioned[i]-unconditioned[i];
      x[i]+=params[0]*(conditioned[i]+(params[1]-1.0)*delta);
    }`;
    g.device.queue.writeBuffer(this.t, 0, new Float32Array([dt, guidance]));
    g.run(src, [this.pixels, ...this.velocities, this.t], (this.n * 108) / 64);
    g.submit();
  }
  async render(
    { photo, garment, category, steps, seed, guidance }: RequestData,
    progress: (i: number) => void,
  ) {
    const g = this.g;
    if (photo.length !== this.n * 576 || garment.length !== photo.length)
      throw Error("Invalid image dimensions");
    g.device.queue.writeBuffer(this.condition, 0, photo);
    g.device.queue.writeBuffer(this.garment, 0, garment);
    g.device.queue.writeBuffer(this.pixels, 0, noise(this.n * 432, seed));
    const times = schedule(steps);
    for (let i = 0; i < steps; i++) {
      const cfg = i === steps - 1 ? 1 : guidance;
      await this.predict(times[i], category);
      if (cfg !== 1) await this.predict(times[i], 0);
      this.update(times[i + 1] - times[i], cfg);
      progress(i + 1);
    }
    const result = new Float32Array(await g.read(this.pixels));
    if (!result.every(Number.isFinite))
      throw Error("Invalid result from this graphics adapter.");
    return result;
  }
}
