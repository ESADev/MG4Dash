// Every clip the launcher plays. The preview, the draft render and the final render all use this one list,
// so a better render replaces the files and changes nothing else.
export const FPS = 60, PARKED = ['home', 'climate', 'energy', 'vehicle', 'settings'], WELCOME_UI = { night: 3.35, day: 2.75 };
const MOVE = 0.85, SWIFT = 1.8;
export const TURN = 1.4;
/** Driving in the panel beside Android Auto: the same view from further away, so that the road fills any panel.
 *  zoom: how much smaller the car is than in the full view. y: where it stands in the picture. */
export const BESIDE = { zoom: 1.6, y: 310 };
/** Where the car stands in the full driving view. */
export const DRIVE_Y = 405;
/** The road runs with the car: 60 km/h passes exactly twice as fast as 30. A video played faster has to be decoded faster, and
 *  the car's screen cannot, so every driving loop exists once per gear, with the frames of a faster drive already left out.
 *  Each number is the speed in km/h at which that gear plays at its own rate; the player takes the gear just above the car's
 *  speed and slows it down, so it never decodes more than about 60 frames a second. */
const SLOWER = [40, 60, 90, 135], FASTER = [90, 135, 200];
export const GEARS = { drive: SLOWER, beside: SLOWER, fast: FASTER, rush: FASTER };
/** The speed at which the clips that lead into a driving loop end. */
export const ENTRY = 30;
export const loopName = (state, gear) => `${state}-gear-${'abcd'[gear]}`;
export const beside = (name) => /beside|rush/.test(name);
// Every loop covers the same lap, so the same part of each shows the same moment. Metres a second for a speed in km/h: slower than life.
const metres = (kmh) => kmh / 6, SLOW = metres(ENTRY), QUICK = metres(120), TAU = 2 * Math.PI;
export const LAP = 72;
/** One curve: at rest, gathers pace, at rest. And the way covered under it. */
const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t ** 3 * (10 - 15 * t + 6 * t * t); };
const way = (t) => t ** 4 * (2.5 - 3 * t + t * t);
/** Between parked poses: most of the way comes early, as with the interface's own moves. */
const swift = (t) => ease(1 - (1 - t) ** SWIFT);
/** The second of the opposite clip that shows the same picture. */
export const turned = (seconds) => MOVE * (1 - (1 - (1 - seconds / MOVE) ** SWIFT) ** (1 / SWIFT));
// 32 revolutions per lap give the tyre a radius of about 36 cm.
const wheel = (m) => -m * 32 * TAU / LAP;
const closeWheel = (m) => Math.round(wheel(m) / TAU) * TAU - wheel(m);

/** views: camera per pose, from the stage. Each clip: name, seconds, at(seconds) giving [camera, options]. */
export function clips(views, look) {
  const night = look === 'night' ? 1 : 0, lamp = night, list = [];
  const mix = (a, b, e) => Object.fromEntries(Object.keys(views[a]).map((k) => [k, views[a][k] + (views[b][k] - views[a][k]) * e]));
  const add = (name, seconds, at, more) => list.push({ name: `${name}-${look}`, seconds, at, ...more });
  // Every move between parked poses exists twice: as it is, and over the charging light
  for (const [lit, glow] of [['', () => ({})], ['lit-', (t) => ({ phase: t / 4 })]]) for (const a of PARKED) for (const b of PARKED) {
    if (a !== b) add(`${lit}${a}-${b}`, MOVE, (t) => [mix(a, b, swift(t / MOVE)), { night, lamp, ...glow(t) }]);
  }
  const driving = (move, fast, road = 1, angle = wheel(move)) => ({ night, lamp, road, fast, move, angle });
  const departure = SLOW * TURN / 2;
  for (const p of PARKED) {
    add(`${p}-drive`, TURN, (t) => {
      const u = t / TURN, e = ease(u), m = SLOW * TURN * way(u) - departure;
      const angle = wheel(m) + closeWheel(-departure) * (1 - e);
      return [mix(p, 'drive', e), { ...driving(m, 0, e, angle), gates: e }];
    });
    if (p === 'home') {
      add('home-beside', TURN, (t) => {
        const u = t / TURN, e = ease(u), m = SLOW * TURN * way(u) - departure;
        return [mix('home', 'beside', e), { ...driving(m, 0, e, wheel(m) + closeWheel(-departure) * (1 - e)), open: 1, gates: e }];
      });
      for (const [from, v] of [['beside', SLOW], ['rush', QUICK]]) add(`${from}-home`, TURN, (t) => {
        const u = t / TURN, e = ease(u), m = v * TURN * (u - way(u));
        return [mix('beside', 'home', e), { ...driving(m, from === 'rush' ? 1 : 0, 1 - e, wheel(m) + closeWheel(v * TURN / 2) * e), open: 1, gates: 0 }];
      });
    }
    for (const [from, v] of [['drive', SLOW], ['fast', QUICK]]) add(`${from}-${p}`, TURN, (t) => {
      const u = t / TURN, e = ease(u), m = v * TURN * (u - way(u));
      const angle = wheel(m) + closeWheel(v * TURN / 2) * e;
      return [mix('drive', p, e), { ...driving(m, from === 'fast' ? 1 : 0, 1 - e, angle), gates: 0 }];
    });
  }
  for (const [name, fast, open] of [['drive', 0, 0], ['fast', 1, 0], ['beside', 0, 1], ['rush', 1, 1]]) GEARS[name].forEach((kmh, gear) => {
    const v = metres(kmh);
    add(loopName(name, gear), LAP / v, (t) => [views[open ? 'beside' : 'drive'], { ...driving(v * t, fast), open }], { loop: true, smooth: true });
  });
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
/** The clip that leads from one state towards another. The driving loops meet in place, not here. */
export const route = (at, to) => {
  if (PARKED.includes(to)) return to;
  if (!PARKED.includes(at)) return to;
  return at === 'home' && beside(to) ? 'beside' : 'drive';
};
