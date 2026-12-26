import type { GPU, Binding } from "./gpu";
import { bind, sum } from "./linear";

export function addClass(g: GPU, v: GPUBuffer, category: number) {
  const src =
    bind(0, "v", "vec4f", true) +
    bind(1, "labels", "vec4h") +
    `
    @compute @workgroup_size(64)
    fn main(@builtin(global_invocation_id) id:vec3u){
      v[id.x]+=vec4f(labels[${category * 320}u+id.x]);
    }`;
  g.run(src, [v, g.weight("y_embedder.weight")], 5);
}
export function normalize(
  g: GPU,
  source: Binding,
  modulation: Binding,
  out: Binding,
  m: number,
) {
  const src =
    bind(0, "x", "vec4f") +
    bind(1, "params", "vec4f") +
    bind(2, "outp", "vec4h", true) +
    `
    var<workgroup> stats: array<vec2f,64>;
    @compute @workgroup_size(64)
    fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index)t:u32){
      let offset=group.x*320;
      var s=vec2f(0.0);
      for(var i=t;i<320;i+=64){
        let u=x[offset+i];
        s+=vec2f(dot(u,vec4f(1.0)),dot(u,u));
      }
      stats[t]=s;
      ${sum("stats")}
      let av=stats[0]/1280.0;
      let rs=inverseSqrt(max(av.y-av.x*av.x,0.0)+0.000001);
      for(var i=t;i<320;i+=64){
        let z=(x[offset+i]-av.x)*rs;
        outp[offset+i]=vec4h(z*(1.0+params[320+i])+params[i]);
      }
    }`;
  g.run(src, [source, modulation, out], m);
}
export function gatedAdd(
  g: GPU,
  x: Binding,
  gate: Binding,
  update: Binding,
  rows: number,
) {
  const src =
    bind(0, "x", "vec4f", true) +
    bind(1, "gate", "vec4f") +
    bind(2, "change", "vec4f") +
    `
    @compute @workgroup_size(128)
    fn main(@builtin(global_invocation_id) id:vec3u){
      let i=id.x;
      x[i]+=gate[i%320]*change[i];
    }`;
  g.run(src, [x, gate, update], (rows * 320) / 128);
}
const geluFn = `fn gelu(a:vec4f)->vec4h{
  return vec4h(a*0.5*(1.0+tanh(clamp(0.7978845608*a*(1.0+0.044715*a*a),vec4f(-12),vec4f(12)))));
}`;
export function activation(g: GPU, inp: Binding, rows: number) {
  const src =
    bind(0, "x", "vec4h", true) +
    geluFn +
    `
    @compute @workgroup_size(128)
    fn main(@builtin(global_invocation_id) id:vec3u){
      x[id.x]=gelu(vec4f(x[id.x]));
    }`;
  g.run(src, [inp], rows * 10);
}
export function positionTable(height: number, width: number) {
  const table = new Float32Array(height * width * 128);
  for (let i = 0; i < width * height; i++) {
    for (let d = 0; d < 128; d += 2) {
      const angle =
        d < 16
          ? 0
          : (d < 72 ? Math.floor(i / width) : i % width) /
            Math.pow(10000, ((d - 16) % 56) / 56);
      table[i * 128 + d] = Math.cos(angle);
      table[i * 128 + d + 1] = Math.sin(angle);
    }
  }
  return table;
}
// Normalize each query and key, apply 2D rotary positions and lay out ten independent heads.
export function splitHeads(
  g: GPU,
  projected: GPUBuffer,
  norm: string,
  angles: GPUBuffer,
  heads: GPUBuffer[],
  rows: number,
  total: number,
  start: number,
  single: boolean,
) {
  const src =
    bind(0, "x", "vec2h") +
    bind(1, "qw", "vec2h") +
    bind(2, "kw", "vec2h") +
    bind(3, "angle", "vec2f") +
    bind(4, "queries", "vec2h", true) +
    bind(5, "keys", "f16", true) +
    bind(6, "values", "vec2h", true) +
    `
    var<workgroup> lengthSq:array<vec2f,64>;
    fn turn(v:vec2f,r:vec2f)->vec2h{return vec2h(vec2f(v.x*r.x-v.y*r.y,v.y*r.x+v.x*r.y));}
    @compute @workgroup_size(64)
    fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index)t:u32){
      let pos=group.x+${start}u;
      let head=group.y;
      let j=group.x*${single ? 4480 : 1920}u+head*64+t;
      let q=vec2f(x[j]);
      let k=vec2f(x[j+640]);
      lengthSq[t]=vec2f(dot(q,q),dot(k,k));
      ${sum("lengthSq")}
      let norm=inverseSqrt(lengthSq[0]/128.0+0.000001);
      let r=angle[(group.x%${rows === total && start === 0 ? total : rows}u)*64+t];
      let a=turn(q*norm.x*vec2f(qw[t]),r);
      let b=turn(k*norm.y*vec2f(kw[t]),r);
      let dest=(head*${total}u+pos)*64+t;
      queries[dest]=a;
      values[dest]=x[j+1280];
      let base=(head*128+2*t)*${total}u+pos;
      keys[base]=b.x;
      keys[base+${total}u]=b.y;
    }`;
  g.run(
    src,
    [
      projected,
      g.weight(norm + ".query_norm.scale"),
      g.weight(norm + ".key_norm.scale"),
      angles,
      ...heads,
    ],
    rows,
    10,
  );
}
// Normalize in FP32 without retaining a full attention matrix for every head.
export function softmax(g: GPU, buf: GPUBuffer, count: number, heads: number) {
  const src =
    bind(0, "x", "vec4h", true) +
    `
    var<workgroup> stats: array<f32,128>;
    @compute @workgroup_size(128)
    fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index)t:u32){
      let first=group.x*${count / 4}u;
      let end=first+${count / 4}u;
      var mx=vec4f(-65504.0);
      for(var j=first+t;j<end;j+=128){mx=max(mx,vec4f(x[j]));}
      stats[t]=max(max(mx.x,mx.y),max(mx.z,mx.w));
      ${sum("stats", 128, "max")}
      let high=stats[0];
      workgroupBarrier();
      var s=0.0;
      for(var j=first+t;j<end;j+=128){
        let value=exp((vec4f(x[j])-high)*0.08838834765);
        s+=dot(value,vec4f(1));x[j]=vec4h(value);
      }
      stats[t]=s;
      ${sum("stats", 128)}
      let mul=1.0/stats[0];
      for(var j=first+t;j<end;j+=128){x[j]=vec4h(vec4f(x[j])*mul);}
    }`;
  g.run(src, [buf], count * heads);
}
export function combine(
  g: GPU,
  attn: GPUBuffer,
  mixed: GPUBuffer,
  out: GPUBuffer,
  total: number,
  single: boolean,
) {
  const src =
    bind(0, "x", "vec4h") +
    bind(1, "outp", "vec4h", true) +
    (single ? bind(2, "mix", "vec4h") + geluFn : "") +
    `
    @compute @workgroup_size(128)
    fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index)t:u32){
      let r=group.x;
      let dest=r*${single ? 1600 : 320}u;
      for(var i=t;i<320;i+=128){
        outp[dest+i]=x[((i/32)*${total}u+r)*32+i%32];
      }
      ${single ? "for(var i=t;i<1280;i+=128){outp[dest+320+i]=gelu(vec4f(mix[r*2240+960+i]));}" : ""}
    }`;
  g.run(src, single ? [attn, out, mixed] : [attn, out], total);
}
