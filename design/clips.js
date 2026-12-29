// Every clip the launcher plays. The preview, the draft render and the final render all use this one list,
// so a better render replaces the files and changes nothing else.
import { ride, stand, picture, throttle, brakes } from './ride.js';
export const FPS = 60, PARKED = ['home', 'climate', 'energy', 'vehicle', 'settings'], WELCOME_UI = { night: 3.35, day: 2.75 };
const MOVE = 0.85, SWIFT = 1.8;
const TURN = 1.4;
// Panel clips include extra scenery around the same optical centre. The player crops it to the panel.
export const OVERSCAN = 1.6, HOME_Y = 325;
/** Each driving scene and the one of the other size, which shows the same moment. */
export const TWIN = { drive: 'beside', beside: 'drive', fast: 'rush', rush: 'fast' };
export const beside = (name) => /beside|rush/.test(name);
// Metres a second. The quick loop covers two laps, so that its shapes do not repeat too soon.
const SLOW = 10, QUICK = 60, PUSH = 6, EASE_OFF = 4.2, BRAKE = 2.8, TAU = 2 * Math.PI;
export const LAP = 216, QUICK_LAP = 2 * LAP;
/** The part of each frame for which the shutter of the fast scenes is open: half of it, as in film. */
const SHUTTER = 0.5;
/** One curve: at rest, gathers pace, at rest. And the way covered under it. */
const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t ** 3 * (10 - 15 * t + 6 * t * t); };
const way = (t) => t ** 4 * (2.5 - 3 * t + t * t);
/** Between parked poses: most of the way comes early, as with the interface's own moves. */
const swift = (t) => ease(1 - (1 - t) ** SWIFT);
/** The second of the opposite clip that shows the same picture. */
export const turned = (seconds) => MOVE * (1 - (1 - (1 - seconds / MOVE) ** SWIFT) ** (1 / SWIFT));
// 96 revolutions per lap give the tyre a radius of about 36 cm.
const wheel = (m) => -m * 96 * TAU / LAP;
const closeWheel = (m) => Math.round(wheel(m) / TAU) * TAU - wheel(m);

/** Where the camera stands beside the parked car and behind the fast one. The stage builds its poses from these. */
export const VIEW = { home: { az: 42, el: 7, h: 3.62, fov: 22 }, fast: { az: 180, el: 5, h: 5.5, fov: 14 } };
const near = stand({ ...VIEW.home, lens: Math.log(VIEW.home.fov) }), far = stand({ ...VIEW.fast, lens: Math.log(VIEW.fast.fov) });
const speedUp = ride({ from: near, to: far, seconds: PUSH, slow: SLOW, gain: QUICK - SLOW, thrust: throttle, lift: 0.0017,
  pilot: { side: 4, along: 1.3, up: 1.4, lens: 1.15, gimbal: 20, reacts: 0.12, catches: 0.3, cuts: 0.24, zooms: 0.5 } });
const slowDown = ride({ from: far, to: near, seconds: EASE_OFF, slow: QUICK, gain: SLOW - QUICK, thrust: brakes, lift: 0.001,
  pilot: { side: 4, along: 1.5, up: 1.8, lens: 1.9, gimbal: 14, reacts: 0.4, catches: 0.25, cuts: -1, zooms: 0.1 } });
/** The second of the opposite clip, between the two speeds, that shows the most similar picture. */
export const reversed = (seconds, slowing) => {
  const [a, b, end] = slowing ? [slowDown, speedUp, PUSH] : [speedUp, slowDown, EASE_OFF], from = a(seconds); let best = 0, least = Infinity;
  for (let t = 0; t <= end; t += 1 / FPS) {
    const to = b(t), miss = ((to.az - from.az) / 25) ** 2 + (2 * Math.log(picture(to) / picture(from))) ** 2 + ((to.speed - from.speed) / 40) ** 2;
    if (miss < least) { least = miss; best = t; }
  }
  return best;
};

// A camera held by hand at speed: pixels of drift. Whole cycles per quick lap, so that the loop closes.
const shake = (m) => {
  const w = (n, at) => Math.sin(m * n * TAU / QUICK_LAP + at);
  return [4.5 * w(5, 0.4) + 3 * w(13, 2.1) + 1.6 * w(29, 0.9) + 0.8 * w(47, 3.3), 3 * w(7, 1.7) + 2.2 * w(17, 0.2) + 1.5 * w(31, 2.6) + 0.9 * w(53, 1.1)];
};
/** The shaken camera, and how far the lights smear: the lens does not keep up, the more so the faster it goes. */
function held(cam, m, amount) {
  const [x, y] = shake(m), [a, b] = shake(m - 5);
  return [{ ...cam, ox: cam.ox + 0.45 * x * amount, oy: cam.oy + 0.45 * y * amount }, { slip: [(x - a) * 1.6 + 3, (y - b) * 1.6 - 1.5, amount] }];
}

/** views: camera per pose, from the stage. Each clip: name, seconds, at(seconds) giving [camera, options]. */
export function clips(views, look) {
  const night = look === 'night' ? 1 : 0, lamp = night, list = [];
  const mix = (a, b, e) => Object.fromEntries(Object.keys(views[a]).map((k) => [k, views[a][k] + (views[b][k] - views[a][k]) * e]));
  const add = (name, seconds, at, more) => list.push({ name: `${name}-${look}`, seconds, at, ...more });
  // Every move between parked poses exists twice: as it is, and over the charging light
  for (const [lit, glow] of [['', () => ({})], ['lit-', (t) => ({ phase: t / 4 })]]) for (const a of PARKED) for (const b of PARKED) {
    if (a !== b) add(`${lit}${a}-${b}`, MOVE, (t) => [mix(a, b, swift(t / MOVE)), { night, lamp, ...glow(t) }]);
  }
  // The car leads. The camera is flown after it (ride.js): it is passed, looks round after the car, cuts in behind it and gives chase.
  const flown = (r) => ({ ...mix('home', 'fast', (r.az - VIEW.home.az) / (VIEW.fast.az - VIEW.home.az)), az: r.az, el: r.el, h: picture(r), lens: r.lens, pan: r.pan, tilt: r.tilt });
  /** Speed, 0..1, and how much of the fast scene is there at it. */
  const pace = (r) => (r.speed - SLOW) / (QUICK - SLOW), scene = (r) => ease(pace(r) / 0.55);
  for (const [normal, quick, open] of [['drive', 'fast', 0], ['beside', 'rush', 1]]) {
    const driving = (move, fast, road = 1, angle = wheel(move)) => ({ night, lamp, road, fast, move, angle, open });
    const departure = SLOW * TURN / 2;
    for (const p of open ? ['home'] : PARKED) {
      add(`${p}-${normal}`, TURN, (t) => {
        const u = t / TURN, e = ease(u), m = SLOW * TURN * way(u) - departure;
        return [mix(p, 'home', e), driving(m, 0, e, wheel(m) + closeWheel(-departure) * (1 - e))];
      });
      for (const [from, v] of [[normal, SLOW], [quick, QUICK]]) { const fast = from === quick, T = fast ? BRAKE : TURN; add(`${from}-${p}`, T, (t) => {
        const u = t / T, e = ease(u), m = v * T * (u - way(u));
        const r = slowDown(u * EASE_OFF);
        const [cam, more] = !fast ? [mix('home', p, e)] : held(p === 'home' ? flown(r) : mix('fast', p, e), m, 1 - e);
        return [cam, { ...driving(m, fast ? 1 - e : 0, 1 - e, wheel(m) + closeWheel(v * T / 2) * e), ...more, ...(fast && { pitch: r.pitch }) }];
      }, { smooth: fast, shutter: fast ? SHUTTER : 0 }); }
    }
    for (const [name, pose, v, fast] of [[normal, 'home', SLOW, 0], [quick, 'fast', QUICK, 1]]) {
      add(name, (fast ? QUICK_LAP : LAP) / v, (t) => { const [cam, more] = held(views[pose], v * t, fast); return [cam, { ...driving(v * t, fast), ...more }]; }, { loop: true, smooth: true, shutter: fast ? SHUTTER : 0 });
    }
    for (const [a, b] of [[normal, quick], [quick, normal]]) {
      const [flight, T] = a === normal ? [speedUp, PUSH] : [slowDown, EASE_OFF];
      add(`${a}-${b}`, T, (t) => {
        const r = flight(t), [cam, more] = held(flown(r), r.way, pace(r));
        return [cam, { ...driving(r.way, scene(r)), ...more, pitch: r.pitch }];
      }, { smooth: true, shutter: SHUTTER });
    }
  }
  // The charging pad lights the same parked poses, so the player can crossfade in place.
  for (const p of PARKED) add(`lit-${p}`, 4, (t) => [views[p], { night, lamp, phase: t / 4 }], { loop: true });
  const part = (t, a, b) => ease((t - a) / (b - a));
  // Starting the car with its lamps on: dark, the lamps draw themselves, light travels over the body, one turn to the home view
  if (night) add('welcome', 4.9, (t) => [mix('front', 'home', part(t, 1.85, 4.45)), { night, lamp: part(t, 0.35, 0.5), run: part(t, 0.35, 1.5), light: part(t, 1.2, 3.5), turn: -2.4 * (1 - part(t, 1.2, 4.2)) }]);
  // With its lamps off, by day: an empty bright studio, the car appears from the roof down while the light glides over it
  else add('welcome', 4.2, (t) => [mix('front', 'home', part(t, 1.1, 3.8)), { night, lamp, show: part(t, 0.1, 1.9), turn: -1.1 * (1 - part(t, 0.1, 3.7)) }]);
  // The car answers the lock: one blink closes it, two open it
  for (const [name, n] of [['lock', 1], ['unlock', 2]]) add(name, 0.45 * n + 0.05, (t) => [views.vehicle, { night, lamp: lamp + (2.4 - lamp) * (t < 0.45 * n ? Math.sin(Math.PI * t / 0.45) ** 2 : 0) }]);
  return list;
}
/** The clip that leads from one state towards another. The two sizes meet in place, not here. */
export const route = (at, to) => {
  if (PARKED.includes(to)) return beside(at) ? 'home' : to;
  if (!PARKED.includes(at)) return to;
  return at === 'home' && beside(to) ? 'beside' : 'drive';
};
