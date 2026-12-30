// Plays the clips as pixel art: one canvas of 128 x 48, six pictures a second, scaled up without smoothing.
// A clip is a strip of pictures (encode-car-media.mjs): no video decoder and no WebGL, only drawImage.
import { car } from './car.js';
import { PARKED, TWIN, beside, reversed, route, turned } from './clips.js';
import { W, H, FPS } from './pixel/spec.js';
const SCALE = 1920 / W;
// Ordered dither: a new picture appears dot by dot, so no colour outside the palette is ever mixed
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export async function createPlayer(stage, look, onProgress = () => {}) {
  const canvas = (w, h, frequent = false) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); return [c, c.getContext('2d', { willReadFrequently: frequent })]; };
  const [screen, out] = canvas(W, H); screen.className = 'pixels'; stage.append(screen);
  stage.style.background = look === 'day' ? '#cfd5e1' : '#0d0e14';
  const [, over] = canvas(W, H), [maskTile, mt] = canvas(4, 4);
  const lengths = await (await fetch('media/pixel/list.json')).json(), files = new Map();
  let got = 0;
  await Promise.all(Object.keys(lengths).map(async (name) => {
    const r = await fetch(`media/pixel/${name}.png`); if (!r.ok) throw new Error(`media/pixel/${name}.png`);
    files.set(name, await createImageBitmap(await r.blob()));
    onProgress(++got / Object.keys(lengths).length);
  }));

  let now = null, was = null, fade = 1, fadeTime = 0.2, rate = 1, shownKey = '';
  /** What plays: a strip, the second it is at, and whether it goes round. */
  const clip = (name, loop = false) => {
    const strip = files.get(name); if (!strip) throw new Error(name);
    const n = lengths[name], still = name.startsWith('still-');
    return { name, strip, n, loop, still, duration: still ? 0 : n / FPS, time: 0, ended: false, rate: 1, small: beside(name.replace(/^still-/, '')), waits: [] };
  };
  const frameOf = (c) => c.still ? 0 : Math.min(c.n - 1, Math.floor(c.time * FPS));
  /** Takes a new picture; the one before stays as it is and the new one dissolves over it. */
  function take(c, seconds) { was = now; if (was) was.held = true; now = c; fadeTime = seconds; fade = seconds ? 0 : 1; shownKey = ''; }
  function start(name, { loop = false, from = 0, part, seconds = 0.2 } = {}) {
    const c = clip(name, loop); c.time = part === undefined ? from : part * c.duration; c.rate = rate;
    take(c, seconds);
    if (car) car.send('log', `${name} play`);
    return c;
  }
  const still = async (name, seconds) => take(clip(`still-${name}`), seconds);
  // While the car charges, every parked pose has a lit loop in place of its still, and the moves between them are lit too.
  let at = 'home', want = 'home', busy = null, wantLook = look, lit = false, wantLit = false, queued = null;
  const parked = () => PARKED.includes(at);
  const part = () => (now.time / now.duration) % 1 || 0;
  const rest = async (seconds, going = false) => {
    if (parked() && !lit) await still(`${at}-${look}`, seconds);
    else start(`${parked() ? 'lit-' : ''}${at}-${look}`, { loop: true, part: going ? part() : 0, seconds });
  };
  /** Until the picture of that moment is on the screen: the clock of a video runs ahead when its decoder starts late. */
  const shown = (v, seconds) => finish(v, () => v.time >= seconds);
  /** A clip to its end, unless `stop` says to leave it. */
  const finish = (v, stop) => new Promise((done) => v.waits.push({ stop, done }));
  const settled = () => at === want && look === wantLook && (lit === wantLit || !parked());
  async function run() {
    if (busy) return; busy = {};
    try {
      while (!settled() || queued) {
        if (queued) { const name = queued; queued = null; if (at === 'vehicle' && want === at) { await finish(start(`${name}-${look}`, { seconds: lit ? 0.15 : 0 }), () => want !== at); await rest(lit ? 0.3 : 0.1); } continue; }
        if (at === want) {
          // Another theme shows the same moment of the loop
          const going = !parked() || (lit && wantLit); look = wantLook; lit = wantLit; await rest(0.7, going); continue;
        }
        if (!parked() && !PARKED.includes(want)) {
          // Android Auto opened or closed on the way: the scene of the other size goes on from the same moment
          if (beside(at) !== beside(want)) { at = TWIN[at]; await rest(0.45, true); continue; }
          // A speed change can reverse mid-orbit. The return clip takes over at the same camera.
          let to = want, from = 0;
          for (;;) {
            const v = start(`${at}-${to}-${look}`, { from, seconds: from ? 0.3 : 0.12 });
            await finish(v, () => {
              const stopping = PARKED.includes(want);
              v.rate = rate * (stopping ? 1.7 : 1);
              return want === at || want === TWIN[at] || (stopping && (at === 'drive' || at === 'beside'));
            });
            if (v.ended) break;
            from = Math.max(0, reversed(Math.min(v.time, v.duration), /fast|rush/.test(at)));
            [at, to] = [to, at];
          }
          at = to; if (!PARKED.includes(want)) await rest(0); continue;
        }
        lit = wantLit;
        let to = route(at, want), from = 0, seconds = parked() ? (lit ? 0.25 : 0.1) : 0.3;
        for (;;) {
          const pair = parked() && PARKED.includes(to), v = start(`${lit && pair ? 'lit-' : ''}${at}-${to}-${look}`, { from, seconds });
          // Turned back on the way: the opposite clip takes over at the same picture
          await finish(v, () => { v.rate = rate * (route(at, want) === to || want === to ? 1 : 1.7); return pair && want === at && v.time < v.duration - 0.1; });
          if (pair && want === at && !v.ended) { from = turned(Math.min(v.time, v.duration)); [at, to] = [to, at]; seconds = 0; continue; }
          break;
        }
        at = to;
        if (at === want) await rest(parked() ? (lit ? 0.3 : 0.15) : 0);
      }
    } finally { busy = null; }
    if (!settled()) run();
  }
  return {
    get state() { return at; }, get resting() { return !busy && PARKED.includes(at) && fade >= 1; }, get busy() { return !!busy; },
    go(state, charge) { if (state === want && charge === wantLit) return; want = state; wantLit = charge; run().catch(console.error); },
    look(l) { wantLook = l; run().catch(console.error); },
    blink(name) { queued = name; run().catch(console.error); },
    speed(r) { rate = r; if (now) now.rate = r; },
    /** seconds: how long the picture before it takes to dissolve into the clip. */
    async welcome(onUi, uiAt, seconds) {
      while (busy) await new Promise((r) => setTimeout(r, 50));
      busy = {}; look = wantLook; lit = wantLit;
      try { const v = start(`welcome-${look}`, { seconds }); await shown(v, uiAt[look]); onUi(); await finish(v, () => false); at = want = 'home'; await rest(0.15); } finally { busy = null; run(); }
    },
    first() { return still(`home-${look}`, 0); },
    /** Once per tick. placeOf(small): left, top and scale of the picture on the screen; small for the driving views of the panel. */
    draw(dt, placeOf) {
      if (!now) return;
      if (!now.still) {
        now.time += dt * now.rate / (rate || 1);
        if (now.time >= now.duration) { if (now.loop) now.time %= now.duration; else { now.time = now.duration; now.ended = true; } }
      }
      for (const w of now.waits.splice(0)) if (now.ended || w.stop()) w.done(); else now.waits.push(w);
      if (fade < 1) fade = Math.min(1, fade + dt / fadeTime); else was = null;
      const places = [was, now].map((c) => c && placeOf(c.small).map((v, i) => Math.round(i < 2 ? v / SCALE : v * W)));
      const step = Math.round(fade * 16), key = [step, ...[was, now].map((c) => c && [c.name, frameOf(c)]), ...places].join();
      if (key === shownKey) return; shownKey = key;
      if (was && step < 16) paint(out, was, places[0]);
      if (step >= 16) return paint(out, now, places[1]);
      paint(over, now, places[1]);
      mt.clearRect(0, 0, 4, 4); BAYER.forEach((v, i) => { if (v < step) mt.fillRect(i % 4, i >> 2, 1, 1); });
      over.globalCompositeOperation = 'destination-in'; over.fillStyle = over.createPattern(maskTile, 'repeat'); over.fillRect(0, 0, W, H); over.globalCompositeOperation = 'source-over';
      out.drawImage(over.canvas, 0, 0);
    },
  };
  /** One picture at its place on the small screen; beyond its edges its outermost pixels go on. */
  function paint(g, c, [x, y, w]) {
    const h = Math.round(w * H / W), sy = frameOf(c) * H, s = c.strip;
    g.imageSmoothingEnabled = false;
    const xs = [[0, 1, 0, x], [0, W, x, w], [W - 1, 1, x + w, W - x - w]], ys = [[0, 1, 0, y], [0, H, y, h], [H - 1, 1, y + h, H - y - h]];
    for (const [ax, aw, dx, dw] of xs) for (const [ay, ah, dy, dh] of ys) if (dw > 0 && dh > 0) g.drawImage(s, ax, sy + ay, aw, ah, dx, dy, dw, dh);
  }
}
