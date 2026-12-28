// Every clip the launcher plays. The preview, the draft render and the final render all use this one list,
// so a better render replaces the files and changes nothing else.
export const FPS = 60, PARKED = ['home', 'climate', 'energy', 'vehicle', 'settings'], WELCOME_UI = { night: 3.35, day: 2.75 };
const MOVE = 1.35, TURN = 2.1, PACE = 2.2;
// Each loop covers a whole number of wind cycles and wheel turns.
const SLOW = 20, QUICK = 160 / 3, WIND_CYCLE = 144;
const LAP = { drive: WIND_CYCLE, fast: WIND_CYCLE * 2 }, TAU = 2 * Math.PI;
/** One curve: at rest, gathers pace, at rest. And the way covered under it. */
const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t ** 3 * (10 - 15 * t + 6 * t * t); };
const way = (t) => t ** 4 * (2.5 - 3 * t + t * t);
// 64 revolutions per wind cycle gives the tyre a radius of about 36 cm.
const wheel = (m) => -m * 64 * TAU / WIND_CYCLE;
const closeWheel = (m) => Math.round(wheel(m) / TAU) * TAU - wheel(m);

/** views: camera per pose, from the stage. Each clip: name, seconds, at(seconds) giving [camera, options]; back: also stored reversed. */
export function clips(views, look) {
  const night = look === 'night' ? 1 : 0, lamp = night, list = [];
  const mix = (a, b, e) => Object.fromEntries(Object.keys(views[a]).map((k) => [k, views[a][k] + (views[b][k] - views[a][k]) * e]));
  const add = (name, seconds, at, more) => list.push({ name: `${name}-${look}`, seconds, at, ...more });
  PARKED.forEach((a, i) => PARKED.slice(i + 1).forEach((b) => add(`${a}-${b}`, MOVE, (t) => [mix(a, b, ease(t / MOVE)), { night, lamp }], { back: `${b}-${a}-${look}` })));
  const driving = (move, fast, road = 1, angle = wheel(move)) => ({ night, lamp, road, fast, move, angle });
  const departure = SLOW * TURN / 2;
  for (const p of PARKED) {
    add(`${p}-drive`, TURN, (t) => {
      const u = t / TURN, e = ease(u), m = SLOW * TURN * way(u) - departure;
      const angle = wheel(m) + closeWheel(-departure) * (1 - e);
      return [mix(p, 'drive', e), driving(m, 0, e, angle)];
    });
    for (const [from, v] of [['drive', SLOW], ['fast', QUICK]]) add(`${from}-${p}`, TURN, (t) => {
      const u = t / TURN, e = ease(u), m = v * TURN * (u - way(u));
      const angle = wheel(m) + closeWheel(v * TURN / 2) * e;
      return [mix('drive', p, e), driving(m, from === 'fast' ? 1 : 0, 1 - e, angle)];
    });
  }
  const gain = QUICK - SLOW;
  add('drive-fast', PACE, (t) => {
    const u = t / PACE, m = PACE * (SLOW * u + gain * way(u) - SLOW - gain / 2);
    return [views.drive, driving(m, ease(u))];
  });
  add('fast-drive', PACE, (t) => {
    const u = t / PACE, m = PACE * (QUICK * u - gain * way(u) - QUICK + gain / 2);
    return [views.drive, driving(m, 1 - ease(u))];
  });
  for (const [name, v, fast] of [['drive', SLOW, 0], ['fast', QUICK, 1]]) {
    add(name, LAP[name] / v, (t) => [views.drive, driving(v * t, fast)], { loop: true });
  }
  // The charging pad lights the same parked pose, so the player can crossfade in place.
  add('charging', 4, (t) => [views.energy, { night, lamp, phase: t / 4 }], { loop: true });
  const part = (t, a, b) => ease((t - a) / (b - a));
  // Starting the car with its lamps on: dark, the lamps draw themselves, light travels over the body, one turn to the home view
  if (night) add('welcome', 4.9, (t) => [mix('front', 'home', part(t, 1.85, 4.45)), { night, lamp: part(t, 0.35, 0.5), run: part(t, 0.35, 1.5), light: part(t, 1.2, 3.5), turn: -2.4 * (1 - part(t, 1.2, 4.2)) }]);
  // With its lamps off, by day: an empty bright studio, the car appears from the roof down while the light glides over it
  else add('welcome', 4.2, (t) => [mix('front', 'home', part(t, 1.1, 3.8)), { night, lamp, show: part(t, 0.1, 1.9), turn: -1.1 * (1 - part(t, 0.1, 3.7)) }]);
  // The car answers the lock: one blink closes it, two open it
  for (const [name, n] of [['lock', 1], ['unlock', 2]]) add(name, 0.45 * n + 0.05, (t) => [views.vehicle, { night, lamp: lamp + (2.4 - lamp) * (t < 0.45 * n ? Math.sin(Math.PI * t / 0.45) ** 2 : 0) }]);
  return list;
}
/** The clip that leads from one state towards another. */
export const route = (at, to) => (to === 'fast' && at !== 'drive' ? 'drive' : to);
