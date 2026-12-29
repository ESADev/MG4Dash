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
// Metres a second. The quick loop covers two laps, so that its shapes do not repeat too soon.
const SLOW = 10, QUICK = 60, PUSH = 6, EASE_OFF = 3.4, BRAKE = 2.4, WARP = 2, TAU = 2 * Math.PI;
export const LAP = 216, QUICK_LAP = 2 * LAP;
/** One curve: at rest, gathers pace, at rest. And the way covered under it. */
const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t ** 3 * (10 - 15 * t + 6 * t * t); };
const way = (t) => t ** 4 * (2.5 - 3 * t + t * t);
/** A launch: gathers pace at once, most of it early, and a long soft landing. */
const launch = (t) => { t = Math.min(1, Math.max(0, t)); return 1 - (1 - t) ** 3 * (1 + 3 * t); };
/** The foot goes down: the car answers at once, hardest in the first moment. And the way covered under it. */
const kick = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 5;
const kicked = (t) => t - (1 - (1 - t) ** 6) / 6;
/** Between parked poses: most of the way comes early, as with the interface's own moves. */
const swift = (t) => ease(1 - (1 - t) ** SWIFT);
/** The second of the opposite clip that shows the same picture. */
export const turned = (seconds) => MOVE * (1 - (1 - (1 - seconds / MOVE) ** SWIFT) ** (1 / SWIFT));
// 96 revolutions per lap give the tyre a radius of about 36 cm.
const wheel = (m) => -m * 96 * TAU / LAP;
const closeWheel = (m) => Math.round(wheel(m) / TAU) * TAU - wheel(m);

/** Slowing down follows the camera path of the acceleration backwards, in less time and with more of it for the turn. */
const back = (u) => Math.max(0, 1 - u) ** WARP;
/** The second of the opposite clip, between the two speeds, that shows the same picture. */
export const reversed = (seconds, slowing) => (slowing ? PUSH * back(seconds / EASE_OFF) : EASE_OFF * (1 - (seconds / PUSH) ** (1 / WARP)));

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
  // The car leads and the camera is caught out: the car darts ahead, for a moment partly out of the picture, while the camera
  // whips round and gives chase. Turn, pull and lens all begin at once and overlap; none waits for another.
  const approach = (u) => PUSH * (SLOW * u + (QUICK - SLOW) * kicked(u));
  const slowing = (u) => EASE_OFF * (QUICK * u - (QUICK - SLOW) * way(u));
  const chase = (q) => {
    const cam = mix('home', 'fast', launch((q * PUSH - 0.06) / 1.25)), a = views.home, b = views.fast, chasing = q + 0.05 * Math.sin(TAU * q);
    cam.h = a.h + (b.h - a.h) * launch(chasing);
    cam.lens = a.lens + (b.lens - a.lens) * launch(q);
    return cam;
  };
  /** Speed, 0..1, along that path, and how much of the fast scene is there. */
  const pace = kick, scene = (q) => launch(q / 0.3);
  /** Metres the camera has fallen behind the car. Only the acceleration has them. */
  const lag = (t) => 2.7 * launch(t / 0.45) * (1 - ease((t - 0.2) / 2.6));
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
        const [cam, more] = !fast ? [mix('home', p, e)] : held(p === 'home' ? chase(back(u)) : mix('fast', p, e), m, 1 - e);
        return [cam, { ...driving(m, fast ? 1 - e : 0, 1 - e, wheel(m) + closeWheel(v * T / 2) * e), ...more }];
      }, { smooth: fast }); }
    }
    for (const [name, pose, v, fast] of [[normal, 'home', SLOW, 0], [quick, 'fast', QUICK, 1]]) {
      add(name, (fast ? QUICK_LAP : LAP) / v, (t) => { const [cam, more] = held(views[pose], v * t, fast); return [cam, { ...driving(v * t, fast), ...more }]; }, { loop: true, smooth: true });
    }
    for (const [a, b] of [[normal, quick], [quick, normal]]) {
      const speeding = a === normal, T = speeding ? PUSH : EASE_OFF;
      add(`${a}-${b}`, T, (t) => {
        const u = t / T, q = speeding ? u : back(u), move = speeding ? approach(u) - approach(1) : slowing(u) - slowing(1);
        const [cam, more] = held(speeding ? { ...chase(q), lag: lag(t) } : chase(q), move, pace(q));
        return [cam, { ...driving(move, scene(q)), ...more }];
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
