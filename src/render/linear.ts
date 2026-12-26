import type { GPU, Binding } from "./gpu";

const lines = (n: number, f: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => f(i)).join("\n");
export const bind = (i: number, name: string, type: string, write = false) =>
  "@group(0) @binding(" +
  i +
  ") var<storage, " +
  (write ? "read_write" : "read") +
  "> " +
  name +
  ":array<" +
  type +
  ">;\n";

// Each thread computes eight adjacent 4-wide products within a 64 x 64 output tile.
// Input and transposed weights use FP16 storage. All sums use FP32.
export function product(
  g: GPU,
  a: Binding,
  b: Binding,
  out: Binding,
  m: number,
  k: number,
  n: number,
  bias?: Binding,
  wide = false,
  batch = 1,
) {
  const ka = k / 4,
    nb = n / 4;
  const src =
    bind(0, "a", "vec4h") +
    bind(1, "b", "vec4h") +
    bind(2, "outp", wide ? "vec4f" : "vec4h", true) +
    (bias ? bind(3, "bias", "vec4h") : "") +
    `
  var<workgroup> lhs:array<vec4h,256>;
  var<workgroup> rhs:array<vec4h,256>;
  @compute @workgroup_size(16,8)
  fn main(@builtin(workgroup_id) group:vec3u, @builtin(local_invocation_id) id:vec3u){
    let t=id.y*16+id.x;
    let y=group.y*64+id.y;
    let x=group.x*16+id.x;
    let ay=group.y*64+t/4;
    let aBase=group.z*${m * ka}u;
    let bBase=group.z*${k * nb}u;
    let cBase=group.z*${m * nb}u;
    ${lines(8, (i) => "var s" + i + "=vec4f(0);")}
    for(var base=0u;base<${k}u;base+=16u){
      ${lines(
        2,
        (i) => `
        lhs[t+${128 * i}u]=a[aBase+(ay+${32 * i}u)*${ka}u+base/4u+(t%4u)];
        rhs[t+${128 * i}u]=b[bBase+(base+id.y+${8 * i}u)*${nb}u+x];
      `,
      )}
      workgroupBarrier();
      for(var kk=0u;kk<4u;kk++){
        let b0=vec4f(rhs[kk*64+id.x]);
        let b1=vec4f(rhs[kk*64+id.x+16]);
        let b2=vec4f(rhs[kk*64+id.x+32]);
        let b3=vec4f(rhs[kk*64+id.x+48]);
        ${lines(
          8,
          (i) => `{
          let left=vec4f(lhs[(id.y+${i * 8}u)*4+kk]);
          s${i}+=left.x*b0+left.y*b1+left.z*b2+left.w*b3;
        }`,
        )}
      }
      workgroupBarrier();
    }
    if(x<${nb}u){
      ${bias ? "let offset=vec4f(bias[x]);" : ""}
      ${lines(
        8,
        (i) => `
        if(y+${i * 8}u<${m}u){
          outp[cBase+(y+${i * 8}u)*${nb}u+x]=${wide ? "vec4f" : "vec4h"}(s${i}${bias ? "+offset" : ""});
        }
      `,
      )}
    }
  }`;
  g.run(
    src,
    bias ? [a, b, out, bias] : [a, b, out],
    Math.ceil(n / 64),
    Math.ceil(m / 64),
    batch,
  );
}
export function linear(
  g: GPU,
  x: Binding,
  key: string,
  out: Binding,
  m: number,
  k: number,
  n: number,
  wide = false,
) {
  product(
    g,
    x,
    g.weight(key + ".weight"),
    out,
    m,
    k,
    n,
    g.weight(key + ".bias"),
    wide,
  );
}

export function sum(name: string, threads = 64, sign = "+") {
  let src = "";
  for (let i = threads / 2; i >= 1; i /= 2) {
    src +=
      "workgroupBarrier(); if(t<" +
      i +
      "u){" +
      name +
      "[t]=" +
      (sign === "+"
        ? name + "[t]+" + name + "[t+" + i + "u]"
        : "max(" + name + "[t]," + name + "[t+" + i + "u])") +
      ";}\n";
  }
  return src + "workgroupBarrier();\n";
}

// Modulation and time embeddings are matrix-vector products, with row-major weights.
export function vector(
  g: GPU,
  x: Binding,
  key: string,
  out: Binding,
  k: number,
  n: number,
  silu: boolean,
) {
  const src =
    bind(0, "x", "vec4f") +
    bind(1, "w", "vec4h") +
    bind(2, "bias", "f16") +
    bind(3, "outp", "f32", true) +
    `
  var<workgroup> partial:array<f32,64>;
  @compute @workgroup_size(64)
  fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index)t:u32){
    var s=0.0;
    let r=group.x;
    for(var i=t;i<${k / 4}u;i+=64u){
      let u=x[i];
      s+=dot(${silu ? "u/(1.0+exp(-u))" : "u"},vec4f(w[r*${k / 4}u+i]));
    }
    partial[t]=s;
    ${sum("partial")}
    if(t==0u){outp[r]=partial[0]+f32(bias[r]);}
  }`;
  g.run(src, [x, g.weight(key + ".weight"), g.weight(key + ".bias"), out], n);
}
