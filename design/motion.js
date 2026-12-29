// One curve for everything that carries weight: least jerk. It starts at rest (or at the speed it already has),
// gathers pace and comes to rest, so a move that is interrupted bends into the next one instead of restarting.
import { car } from './car.js';

export class Track {
  constructor(v) { this.v = this.to_ = v; this.speed = 0; this.k = null; }
  to(target, seconds) {
    if (target === this.to_ && !this.k) return;
    if (!(seconds > 0)) { this.v = this.to_ = target; this.speed = 0; this.k = null; return; }
    const T = seconds, h = target - this.v, w = this.speed;
    this.to_ = target; this.t = 0; this.T = T;
    this.k = [this.v, w, 0, (10 * h - 6 * w * T) / T ** 3, (-15 * h + 8 * w * T) / T ** 4, (6 * h - 3 * w * T) / T ** 5];
  }
  step(dt) {
    if (!this.k) return false;
    const t = this.t = Math.min(this.T, this.t + dt), [a, b, , d, e, f] = this.k;
    this.v = a + t * (b + t * t * (d + t * (e + t * f)));
    this.speed = b + t * t * (3 * d + t * (4 * e + t * 5 * f));
    if (t >= this.T) { this.v = this.to_; this.speed = 0; this.k = null; }
    return true;
  }
}

// ── Colours that drift into one another, in place of a picture that is not there yet ─
const grid = Array.from({ length: 65536 }, (_, i) => { const x = Math.sin((i + 1) * 12.9898) * 43758.5453; return x - Math.floor(x); });
const at = (x, y) => grid[((y & 255) << 8) | (x & 255)];
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j;
  u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10);
  const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// The theme's own ground fills most of it, its contrast colour only the peaks. The last colour is a rare spark.
export const WAITING_STOPS = [0.4, 0.66, 0.88, 1.02];
export const WAITING = {
  night: [[13, 13, 13], [36, 36, 36], [76, 76, 76], [237, 237, 237], [157, 32, 32]],
  day: [[251, 251, 251], [222, 222, 222], [162, 162, 162], [54, 54, 54], [199, 40, 40]],
};
/** Draws colours drifting from the ground to the light. stops: where each one is pure; a colour beyond them is the spark. */
export function soup(canvas, stops = [0, 0.25, 0.5, 0.75, 1]) {
  // In the car fewer, larger patches: the smoothing of the enlarged picture blends them
  const W = canvas.width = car ? 48 : 96, H = canvas.height = car ? 18 : 36, unit = 96 / W, g = canvas.getContext('2d'), img = g.createImageData(W, H);
  return (t, push, c) => {
    for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
      const X = x * unit / 30 + push, Y = y * unit / 22;
      const a = noise(X + t * 0.22, Y - t * 0.13), b = noise(X * 1.1 - t * 0.17 + 40, Y + t * 0.2 + 9);
      const f = noise(X + a * 2.4 + t * 0.1, Y + b * 2.4), q = noise(X * 1.7 + b * 1.6 + 80, Y * 1.7 - a * 1.6 + t * 0.15);
      const v = Math.min(0.999, Math.max(stops[0], (f * 0.75 + q * 0.45 - 0.2) * 1.25)); let i = 0; while (v >= stops[i + 1]) i++;
      const r = (v - stops[i]) / (stops[i + 1] - stops[i]);
      let s = c.length > stops.length ? Math.min(1, Math.max(0, (q - 0.925) / 0.06)) : 0; s *= s * (3 - 2 * s);
      for (let k = 0; k < 3; k++) { const n = c[i][k] + (c[i + 1][k] - c[i][k]) * r; img.data[o + k] = s ? n + (c[stops.length][k] - n) * s : n; }
      img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  };
}
