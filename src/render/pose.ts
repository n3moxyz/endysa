import { measure, extent } from "../vision/fit";
import { labels as L, type Scene } from "../vision/labels";
import { canvas } from "../vision/scan";

type Point = [number, number];
const bones = [
  [1, 2],
  [1, 5],
  [2, 3],
  [3, 4],
  [5, 6],
  [6, 7],
  [1, 8],
  [8, 9],
  [9, 10],
  [1, 11],
  [11, 12],
  [12, 13],
  [1, 0],
  [0, 14],
  [14, 16],
  [0, 15],
  [15, 17],
];
// Approximate the body-pose channel from the same clothing segmentation. No separate face or pose service.
export function drawPose(scene: Scene, w: number, h: number) {
  const { width, height } = scene.photo;
  const frame = measure(scene)!;
  const {
    shoulder: s,
    waist,
    ankle,
    chestX: x,
    shoulderWidth: sw,
    waistX: hip,
    footX,
  } = frame;
  const head = extent(scene, [L.face])!;
  const arms = [L.armA, L.armB]
    .map((i) => extent(scene, [i]))
    .filter((v) => !!v)
    .sort((a, b) => a.left - b.left);
  const shoes = [L.shoeA, L.shoeB]
    .map((i) => extent(scene, [i]))
    .filter((v) => !!v)
    .sort((a, b) => a.left - b.left);
  const chest = waist - s;
  const leg = ankle - waist;
  const nose: Point = [
    head.left + head.width / 2,
    head.top + (s - head.top) * 0.47,
  ];
  const neck: Point = [x, s + chest * 0.085];
  const points: Point[] = [nose, neck];
  for (const side of [0, 1]) {
    const dir = side ? 1 : -1;
    const arm = arms.length === 2 ? arms[side] : undefined;
    const wristY = arm
      ? Math.min(waist + 0.66 * chest, arm.top + arm.height - 0.34 * chest)
      : s + 1.58 * chest;
    let mid = 0,
      count = 0;
    for (let col = 0; col < width; col++) {
      const mask = scene.labels[Math.round(wristY) * width + col];
      if ((mask === L.armA || mask === L.armB) && (col - x) * dir > 0) {
        mid += col;
        count++;
      }
    }
    const wrist: Point = [
      count
        ? mid / count
        : arm
          ? arm.left + arm.width / 2
          : x + dir * sw * 0.47,
      wristY,
    ];
    const elbow: Point = [
      0.5 * (x + dir * sw * 0.54 + wrist[0]),
      s + chest * 0.83,
    ];
    points.push([x + dir * sw * 0.39, s + 0.085 * chest], elbow, wrist);
  }
  for (const side of [0, 1]) {
    const dir = side ? 1 : -1;
    const shoe = shoes.length === 2 ? shoes[side] : undefined;
    const foot: Point = [
      shoe ? shoe.left + shoe.width / 2 : footX + dir * 0.21 * sw,
      ankle - 0.027 * leg,
    ];
    points.push(
      [hip + dir * 0.24 * sw, waist + 0.18 * leg],
      [(hip + dir * 0.22 * sw + foot[0]) / 2, waist + 0.58 * leg],
      foot,
    );
  }
  points.push(
    [nose[0] - 0.19 * head.width, nose[1] - head.width * 0.155],
    [nose[0] + 0.19 * head.width, nose[1] - head.width * 0.155],
    [nose[0] - 0.46 * head.width, nose[1]],
    [nose[0] + 0.46 * head.width, nose[1]],
  );
  const ctx = canvas(w, h, true);
  const scale = Math.min(w / width, h / height);
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, w, h);
  ctx.translate((w - width * scale) / 2, (h - height * scale) / 2);
  ctx.scale(scale, scale);
  const shade = (i: number, k: number) => {
    const v = Math.min(255, Math.floor(Math.floor(20 + (220 * i) / 17) * k));
    return "rgb(" + v + "," + v + "," + v + ")";
  };
  const radius = (4 * height) / 1000;
  bones.forEach(([a, b], i) => {
    const p = points[a],
      q = points[b];
    const angle = Math.atan2(p[1] - q[1], p[0] - q[0]);
    ctx.fillStyle = shade(i, 0.6);
    ctx.beginPath();
    ctx.ellipse(
      (p[0] + q[0]) / 2,
      (p[1] + q[1]) / 2,
      Math.hypot(p[0] - q[0], p[1] - q[1]) / 2,
      radius,
      angle,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  });
  points.forEach(([x, y], i) => {
    ctx.fillStyle = shade(
      bones.findIndex((b) => b.includes(i)),
      1.3,
    );
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  });
  // A simple hand guide keeps long cuffs away from the fingertips.
  for (const side of [0, 1]) {
    const [wx, wy] = points[side ? 7 : 4];
    const dir = side ? 1 : -1;
    for (let f = 0; f < 5; f++) {
      const length = [0.24, 0.34, 0.38, 0.36, 0.29][f] * chest;
      const dx = (f - 2) * 0.032 * chest;
      for (let i = 0; i <= 4; i++) {
        const u = i / 4;
        ctx.fillStyle = "#f0f0f0";
        ctx.beginPath();
        ctx.arc(
          wx + dir * (dx * Math.min(1, u * 3) - chest * 0.045 * u * u),
          wy + length * u,
          radius * 0.84,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
  }
  return ctx.getImageData(0, 0, w, h).data;
}
