// Every clip the launcher plays. The preview, the draft render and the final render all use this one list,
// so a better render replaces the files and changes nothing else.
export const FPS = 60, PARKED = ['home', 'climate', 'energy', 'vehicle', 'settings'], WELCOME_UI = 3.35;
const MOVE = 1.35, TURN = 2.1, PACE = 2.2;
// Metres per second on the road, and the length of the loops. The road repeats every 144 m, the light threads every 288 m.
const SLOW = 20, QUICK = 160 / 3, LAP = { drive: 144, fast: 288 };
/** One curve: at rest, gathers pace, at rest. And the way covered under it. */
const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t ** 3 * (10 - 15 * t + 6 * t * t); };
const way = (t) => t ** 4 * (2.5 - 3 * t + t * t);
const wave = (p) => Math.sin(2 * Math.PI * p) - Math.sin(4 * Math.PI * p) / 2, turns = (p, n) => Math.sin(2 * Math.PI * n * p);
const wheel = (m) => -m / 0.36;

/** views: camera per pose, from the stage. Each clip: name, seconds, at(seconds) giving [camera, options]; back: also stored reversed. */
export function clips(views, look) {
  const night = look === 'night' ? 1 : 0, lamp = night, list = [];
  const mix = (a, b, e) => Object.fromEntries(Object.keys(views[a]).map((k) => [k, views[a][k] + (views[b][k] - views[a][k]) * e]));
  const add = (name, seconds, at, more) => list.push({ name: `${name}-${look}`, seconds, at, ...more });
  PARKED.forEach((a, i) => PARKED.slice(i + 1).forEach((b) => add(`${a}-${b}`, MOVE, (t) => [mix(a, b, ease(t / MOVE)), { night, lamp }], { back: `${b}-${a}-${look}` })));
  for (const p of PARKED) {
    add(`${p}-drive`, TURN, (t) => { const e = ease(t / TURN), m = SLOW * TURN * (way(t / TURN) - 0.5); return [mix(p, 'drive', e), { night, lamp, road: e, move: m, angle: wheel(m) }]; });
    for (const [from, v] of [['drive', SLOW], ['fast', QUICK]]) add(`${from}-${p}`, TURN, (t) => { const u = t / TURN, e = ease(u), m = v * TURN * (u - way(u)); return [mix(from, p, e), { night, lamp, road: 1 - e, fast: from === 'fast' ? 1 - e : 0, move: m, angle: wheel(m) }]; });
  }
  const gain = QUICK - SLOW;
  add('drive-fast', PACE, (t) => { const u = t / PACE, e = ease(u); return [mix('drive', 'fast', e), { night, lamp, road: 1, fast: e, move: PACE * (SLOW * u + gain * way(u) - SLOW - gain / 2) }]; });
  add('fast-drive', PACE, (t) => { const u = t / PACE, e = ease(u); return [mix('fast', 'drive', e), { night, lamp, road: 1, fast: 1 - e, move: PACE * (QUICK * u - gain * way(u) - QUICK + gain / 2) }]; });
  for (const [name, v, sway] of [['drive', SLOW, 1.6], ['fast', QUICK, 1.4]]) {
    const T = LAP[name] / v, n = Math.round(T * 1.1);
    add(name, T, (t) => { const p = t / T, c = { ...views[name] }; c.az += sway * wave(p); if (name === 'fast') c.oy += (turns(p, n * 2) + turns(p, n * 3 - 1)) * 0.5;
      return [c, { night, lamp, road: 1, fast: name === 'fast' ? 1 : 0, move: v * t, bob: (turns(p, n) + turns(p, n + 5)) * 0.0026, pitch: turns(p, n - 2) * 0.0011 }]; }, { loop: true });
  }
  // Starting the car: dark, the lamps draw themselves, light travels over the body, one turn to the home view
  const part = (t, a, b) => ease((t - a) / (b - a));
  add('welcome', 4.9, (t) => [mix('front', 'home', part(t, 1.85, 4.45)), { night, lamp: part(t, 0.35, 0.5) * (night ? 1 : 1 - part(t, 4.4, 4.88)), run: part(t, 0.35, 1.5), light: part(t, 1.2, 3.5), turn: -2.4 * (1 - part(t, 1.2, 4.2)) }]);
  // The car answers the lock: one blink closes it, two open it
  for (const [name, n] of [['lock', 1], ['unlock', 2]]) add(name, 0.45 * n + 0.05, (t) => [views.vehicle, { night, lamp: lamp + (2.4 - lamp) * (t < 0.45 * n ? Math.sin(Math.PI * t / 0.45) ** 2 : 0) }]);
  return list;
}
/** The clip that leads from one state towards another. */
export const route = (at, to) => (to === 'fast' && at !== 'drive' ? 'drive' : to);
