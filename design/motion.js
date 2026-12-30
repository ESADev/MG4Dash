// One curve for everything that carries weight: least jerk. It starts at rest (or at the speed it already has),
// gathers pace and comes to rest, so a move that is interrupted bends into the next one instead of restarting.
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
