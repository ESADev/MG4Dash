// Every clip the launcher plays. The preview, the draft render and the final render all use this one list,
// so a better render replaces the files and changes nothing else.
export const FPS = 60, PARKED = ['home', 'climate', 'energy', 'vehicle', 'settings'], WELCOME_UI = { night: 3.35, day: 2.75 };
const MOVE = 0.85, SWIFT = 1.8;
const TURN = 1.4;
// Panel clips include extra scenery around the same optical centre. The player crops it to the panel.
export const OVERSCAN = 1.6, HOME_Y = 325;
/** Each driving scene and the one of the other size, which shows the same moment. */
export const TWIN = { drive: 'beside', beside: 'drive', fast: 'rush', rush: 'fast' };
export const beside = (name) => /beside|rush/.test(name);
// Metres a second. Every loop covers the same lap: at double the pace it is half as long.
const SLOW = 10, QUICK = 30, PUSH = 2.2, TAU = 2 * Math.PI;
export const LAP = 216;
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

// Keep the rear axle centred. Suspension and fine road vibration
// use whole cycles per lap, so position, velocity and acceleration match across the cut.
function follow(cam, metres, strength = 1) {
  const t = metres * TAU / LAP, wave = (n, offset) => Math.sin(n * t + offset);
  const heave = 2.4 * wave(11, 1.2) + 1.6 * wave(29, 2.4) + 1.15 * wave(47, 0.6) + 0.75 * wave(73, 1.9);
  return { ...cam,
    el: cam.el + strength * (0.68 * wave(2, 0.8) + 0.32 * wave(3, 0.2) + 0.035 * wave(17, 2)),
    h: cam.h * (1 + strength * (0.023 * wave(2, -0.3) + 0.009 * wave(5, 0.8))),
    oy: cam.oy + strength * (9 * wave(3, 0.55) + heave),
  };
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
  // Sweep around the flank, then let the car pull away while the lens tightens.
  // Deceleration follows exactly the same camera path in reverse.
  const approach = (u) => PUSH * (SLOW * u + (QUICK - SLOW) * way(u));
  const chase = (u) => {
    const orbit = ease(u / 0.6), pull = ease((u - 0.6) / 0.4);
    const cam = orbit < 1 ? mix('home', 'rear', orbit) : mix('rear', 'fast', pull);
    const arc = Math.sin(Math.PI * orbit) ** 2, surge = Math.sin(Math.PI * pull) ** 2;
    cam.el += 3.8 * arc - 1.3 * surge;
    // The camera falls behind on acceleration, then catches up as the lens settles.
    cam.h *= 1 + 0.055 * surge;
    return follow(cam, approach(u) - approach(1), ease((u - 0.38) / 0.49));
  };
  for (const [normal, quick, open] of [['drive', 'fast', 0], ['beside', 'rush', 1]]) {
    const driving = (move, fast, road = 1, angle = wheel(move)) => ({ night, lamp, road, fast, move, angle, open });
    const departure = SLOW * TURN / 2;
    for (const p of open ? ['home'] : PARKED) {
      add(`${p}-${normal}`, TURN, (t) => {
        const u = t / TURN, e = ease(u), m = SLOW * TURN * way(u) - departure;
        return [mix(p, 'home', e), driving(m, 0, e, wheel(m) + closeWheel(-departure) * (1 - e))];
      });
      for (const [from, v] of [[normal, SLOW], [quick, QUICK]]) add(`${from}-${p}`, TURN, (t) => {
        const u = t / TURN, e = ease(u), m = v * TURN * (u - way(u));
        const fast = from === quick;
        const cam = !fast ? mix('home', p, e) : p === 'home' ? chase(1 - u) : follow(mix('fast', p, e), m, 1 - e);
        return [cam, driving(m, fast ? 1 - e : 0, 1 - e, wheel(m) + closeWheel(v * TURN / 2) * e)];
      }, { smooth: from === quick });
    }
    for (const [name, pose, v, fast] of [[normal, 'home', SLOW, 0], [quick, 'fast', QUICK, 1]]) {
      add(name, LAP / v, (t) => [fast ? follow(views[pose], v * t) : views[pose], driving(v * t, fast)], { loop: true, smooth: true });
    }
    for (const [a, b] of [[normal, quick], [quick, normal]]) {
      add(`${a}-${b}`, PUSH, (t) => {
        const u = t / PUSH, progress = a === normal ? u : 1 - u;
        const move = a === normal ? approach(u) - approach(1) : -approach(1 - u);
        return [chase(progress), driving(move, ease(progress))];
      }, { smooth: true });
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
