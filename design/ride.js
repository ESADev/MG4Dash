// The drive between the two speeds, worked out instead of drawn: the car has a motor and springs, the camera is a drone with a pilot.
// Nothing here follows an easing curve. Forces act on masses in small steps, so every move grows out of the one before it.
const STEP = 1 / 960, KEEP = 8, RAD = Math.PI / 180;
const clamp = (t) => Math.min(1, Math.max(0, t)), soft = (t) => { t = clamp(t); return t ** 3 * (10 - 15 * t + 6 * t * t); };

/** A mass that is steered towards a goal: `pull` is how eagerly (rad/s), `damp` 1 arrives without passing it, `delay` how long its force takes to build. */
const mass = (at, pull, damp, delay) => ({ at, speed: 0, force: 0,
  step(goal, push = 0) {
    this.force += ((goal - this.at) * pull * pull - 2 * damp * pull * this.speed - this.force) * STEP / delay;
    this.speed += (this.force + push) * STEP; this.at += this.speed * STEP;
  } });

/**
 * from, to: { side, along, up, lens } of the camera, seen from the car (metres; along: behind the car).
 * thrust(t): the car's acceleration over time, any scale. gain: metres a second it adds up to. pilot: how the drone is flown.
 */
export function ride({ from, to, seconds, slow, gain, thrust, pilot, lift }) {
  const n = Math.round(seconds / STEP); let area = 0;
  for (let i = 0; i < n; i++) area += thrust((i + 0.5) * STEP) * STEP;
  const power = (t) => thrust(t) / area * gain;
  const side = mass(from.side, pilot.side, 1, 0.12), along = mass(from.along, pilot.along, 1, 0.16), up = mass(from.up, pilot.up, 1, 0.2), lens = mass(from.lens, pilot.lens, 1, 0.25);
  const bearing = () => Math.atan2(side.at, along.at), slope = () => Math.atan2(up.at, Math.hypot(side.at, along.at));
  const turn = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const yaw = mass(bearing(), pilot.gimbal, 0.8, 0.02), tilt = mass(slope(), pilot.gimbal * 1.3, 0.9, 0.02), body = mass(0, 9.5, 0.42, 0.004);
  let speed = slow, way = 0, known = 0, inside = false; const rows = [];
  for (let i = 0; i <= n; i++) {
    const t = i * STEP, a = power(t);
    if (i % KEEP === 0) rows.push([side.at, along.at, up.at, lens.at, turn(bearing() - yaw.at), slope() - tilt.at, body.at, speed, way]);
    // The pilot sees the change late, and matches the car's push only after a moment. Until then the car simply leaves.
    const seen = t > pilot.reacts; known += ((seen ? a : 0) - known) * STEP / pilot.catches;
    along.step(seen ? to.along : from.along, a - known);
    // It holds its line until the car has come far enough past, then cuts in behind it.
    if (seen && (along.at - from.along) / (to.along - from.along) > pilot.cuts) inside = true;
    side.step(inside ? to.side : from.side); up.step(seen ? to.up : from.up); lens.step(t > pilot.zooms ? to.lens : from.lens);
    yaw.step(yaw.at + turn(bearing() - yaw.at)); tilt.step(slope()); body.step(a * lift);
    speed += a * STEP; way += speed * STEP;
  }
  // What is still missing at the end is made up on the way, so that the loop takes over from rest at exactly its own view.
  const last = rows.at(-1), goal = [to.side, to.along, to.up, to.lens, 0, 0, 0, slow + gain, last[8]], miss = goal.map((g, k) => g - last[k]);
  rows.forEach((r, i) => { const e = soft((i / (rows.length - 1) - 0.4) / 0.6); r.forEach((_, k) => { r[k] += miss[k] * e; }); });
  return (t) => {
    const p = clamp(t / seconds) * (rows.length - 1), i = Math.min(rows.length - 2, Math.floor(p)), f = p - i;
    const [x, z, y, l, pan, tip, pitch, v, m] = rows[i].map((a, k) => a + (rows[i + 1][k] - a) * f);
    const flat = Math.hypot(x, z);
    return { az: 180 - Math.atan2(x, z) / RAD, el: Math.atan2(y, flat) / RAD, away: Math.hypot(flat, y), lens: l, pan: pan / RAD, tilt: tip / RAD, pitch: pitch / RAD, speed: v, way: m - last[8], miss };
  };
}
/** The view of a pose in those terms, and back: `h` is the height of the picture at the car. */
export const stand = (v) => { const d = v.h / 2 / Math.tan(Math.exp(v.lens) * RAD / 2), e = v.el * RAD, a = v.az * RAD; return { side: Math.sin(a) * Math.cos(e) * d, along: -Math.cos(a) * Math.cos(e) * d, up: Math.sin(e) * d, lens: v.lens }; };
export const picture = (r) => 2 * r.away * Math.tan(Math.exp(r.lens) * RAD / 2);

/** An electric car: the push builds within half a second, holds, then fades as the speed grows. */
export const throttle = (t) => soft(t / 0.55) * (1 - soft((t - 0.9) / 4.5));
export const brakes = (t) => soft(t / 0.45) * (1 - soft((t - 0.8) / 2.5));
