// Plays the rendered clips as plain layers: the picture of now over the one before, which stays while the new one fades in.
// No WebGL: a car's graphics driver may fail to hand it a video, while every browser can show one.
import { car } from './car.js';
import { PARKED, TWIN, beside, reversed, route, turned } from './clips.js';
// The ground around a picture that does not fill the screen, in widths and heights of that picture: it stands in the middle of 9 x 7,
// enough for the smallest picture, that of the narrowest panel
const COLS = 9, ROWS = 7, WIDE = 40, HIGH = 30;
/** What goes on beyond a picture's edges: its last column to the sides; its last row above and below, more and more blurred. */
function groundOf(picture) {
  const w = COLS * WIDE, h = ROWS * HIGH, small = new OffscreenCanvas(WIDE, HIGH), r = small.getContext('2d', { willReadFrequently: true });
  r.imageSmoothingQuality = 'high'; r.drawImage(picture, 0, 0, WIDE, HIGH);
  const from = r.getImageData(0, 0, WIDE, HIGH).data, out = new OffscreenCanvas(w, h), o = out.getContext('2d'), to = o.createImageData(w, h), unit = (v) => Math.min(1, Math.max(0, v));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / WIDE - (COLS - 1) / 2, v = (y + 0.5) / HIGH - (ROWS - 1) / 2, far = Math.max(0, -v, v - 1), row = Math.round(unit(v) * (HIGH - 1)) * WIDE, n = (y * w + x) * 4, taps = far ? 5 : 0;
    for (let i = -taps; i <= taps; i++) { const k = (row + Math.round(unit(u + i * (0.004 + far * 0.09)) * (WIDE - 1))) * 4; for (let c = 0; c < 3; c++) to.data[n + c] += from[k + c] / (taps * 2 + 1); }
    to.data[n + 3] = 255;
  }
  o.putImageData(to, 0, 0); return out;
}

export async function createPlayer(stage, look, onProgress = () => {}) {
  // Until the first picture the stage has the theme's own ground (in the dark theme the opening starts in black)
  stage.style.background = look === 'day' ? '#e2e2e2' : '#000';
  const pixelMedia = !!car || document.documentElement.hasAttribute('data-pixel-media');
  stage.toggleAttribute('data-pixel-media', pixelMedia);
  const frames = new WeakMap();
  const surface = (e) => frames.get(e)?.canvas ?? e;
  // A canvas out of sight takes no part in drawing; a video stays, ready to go on
  const hide = (e) => { const layer = surface(e); layer.style.opacity = 0; if (layer.tagName === 'CANVAS') layer.style.display = 'none'; };
  const show = (e, alpha) => { const layer = surface(e); layer.style.opacity = alpha; if (layer.style.display) layer.style.display = ''; };
  const layer = (e, name) => { e.className = name; hide(e); stage.append(e); return e; };
  const ground = () => layer(Object.assign(document.createElement('canvas'), { width: COLS * WIDE, height: ROWS * HIGH }), 'ground');
  let now = null, was = null, spare = ground(), other = ground(), fade = 1, fadeTime = 0.2, rate = 1, held = 0, changed = true, shownPlace = '';

  // Everything is loaded before the first picture: a tap must never wait for a file
  const files = new Map(), list = await (await fetch('media/list.json')).json(); let got = 0;
  // The app reads its clips from its own package at once: there they are not copied into memory, and of the pictures
  // only those of the theme shown are kept ready
  const early = (name) => !car || name.includes(look) || /^(beside|rush)-/.test(name);
  // Only what is waited for here counts: the other theme's pictures are read when first asked for
  const total = list.filter((name) => !name.endsWith('.webp') || early(name)).length;
  const get = async (name) => { const r = await fetch(`media/${name}`); if (!r.ok) throw new Error(`media/${name}`); const b = await r.blob(); onProgress(Math.min(1, ++got / total)); return b; };
  const grounds = new Map(), pictureOf = async (name) => {
    const b = await createImageBitmap(await get(name)), c = layer(Object.assign(document.createElement('canvas'), { width: b.width, height: b.height }), 'picture');
    grounds.set(name.replace(/\.\w+$/, ''), groundOf(b)); c.getContext('2d').drawImage(b, 0, 0); b.close(); return c;
  };
  await Promise.all(list.map(async (name) => {
    if (!name.endsWith('.webp')) files.set(name.replace(/\.\w+$/, ''), car ? (onProgress(++got / total), `media/${name}`) : URL.createObjectURL(await get(name)));
    else if (early(name)) files.set(name.replace(/\.\w+$/, '.still'), await pictureOf(name));
  }));
  const picture = async (name) => { if (!files.has(`${name}.still`)) files.set(`${name}.still`, await pictureOf(`${name}.webp`)); return files.get(`${name}.still`); };
  function copyFrame(v) {
    const frame = frames.get(v);
    if (!frame || v.readyState < 2) return;
    const { canvas, context } = frame;
    if (canvas.width !== v.videoWidth || canvas.height !== v.videoHeight) {
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
    }
    context.drawImage(v, 0, 0);
  }
  function video() {
    const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
    if (!pixelMedia) return layer(v, 'picture');
    // Copy each decoded frame at its encoded size. Only the compositor scales the canvas.
    const canvas = layer(document.createElement('canvas'), 'picture');
    frames.set(v, { canvas, context: canvas.getContext('2d', { alpha: false }) });
    v.hidden = true;
    stage.append(v);
    const next = () => { copyFrame(v); v.requestVideoFrameCallback(next); };
    v.requestVideoFrameCallback(next);
    return v;
  }
  const videos = [video(), video()];
  let front = videos[0];
  /** A video nobody sees: the third is made only when a turn comes before the fade is over. */
  const free = () => videos.find((v) => v !== front && v !== now?.e && v !== was?.e) ?? (videos.push(video()), videos.at(-1));

  /** The ground of a clip goes from that of the picture it leaves to that of the one it reaches. */
  function groundsFor(name) {
    const l = name.endsWith('day') ? 'day' : 'night', parts = name.replace(/^lit-/, '').split('-').slice(0, -1), find = (n) => grounds.get(`${n}-${l}`) ?? grounds.get(`home-${l}`);
    return [find(parts[0]), find(parts.at(-1))];
  }
  /** Takes a new picture; the one before stays as it is and the new one fades in over it. */
  function take(e, name, seconds) {
    if (was && was.e !== e) hide(was.e);
    was = now; [spare, other] = [other, spare];
    now = { e, ground: spare, from: groundsFor(name), small: beside(name), mixed: -1 };
    if (was) { surface(was.e).style.zIndex = 1; was.ground.style.zIndex = 0; show(was.e, 1); }
    surface(e).style.zIndex = 3; now.ground.style.zIndex = 2;
    if (was?.e === e) was = null;
    fadeTime = seconds; fade = seconds ? 0 : 1; held = 0.25; changed = true;
  }
  const once = (e, name) => new Promise((r) => e.addEventListener(name, r, { once: true }));
  /** from: seconds, or with `part` a part of the clip's length. */
  async function start(name, { loop = false, from = 0, part, seconds = 0.2 } = {}) {
    const v = free(), url = files.get(name); if (!url) throw new Error(name);
    if (v.getAttribute('src') !== url) { v.src = url; await once(v, 'loadeddata'); }
    if (part !== undefined) from = part * v.duration;
    v.loop = loop; v.playbackRate = rate;
    if (Math.abs(v.currentTime - from) > 0.001) { v.currentTime = from; await once(v, 'seeked'); }
    const asked = performance.now();
    await v.play(); copyFrame(v); const before = front; front = v; take(v, name, seconds); before.pause();
    if (car) {
      const started = Math.round(performance.now() - asked), before = v.getVideoPlaybackQuality();
      setTimeout(() => {
        if (front !== v || v.getAttribute('src') !== url) return;
        const after = v.getVideoPlaybackQuality();
        car.send('log', `${name} play ${started} ms, frames ${after.totalVideoFrames - before.totalVideoFrames}, dropped ${after.droppedVideoFrames - before.droppedVideoFrames}`);
      }, 1200);
    }
    return v;
  }
  const still = async (name, seconds) => { const e = await picture(name); front.pause(); take(e, name, seconds); };

  // While the car charges, every parked pose has a lit loop in place of its still, and the moves between them are lit too.
  let at = 'home', want = 'home', busy = null, wantLook = look, lit = false, wantLit = false, queued = null;
  const parked = () => PARKED.includes(at);
  const part = () => (front.currentTime / front.duration) % 1 || 0;
  const rest = async (seconds, going = false) => {
    if (parked() && !lit) await still(`${at}-${look}`, seconds);
    else await start(`${parked() ? 'lit-' : ''}${at}-${look}`, { loop: true, part: going ? part() : 0, seconds });
  };
  /** Until the picture of that moment is on the screen: the clock of a video runs ahead when its decoder starts late. */
  const shown = (v, seconds) => new Promise((r) => { const see = (_, m) => { if (m?.mediaTime >= seconds) r(); else v.requestVideoFrameCallback(see); }; v.addEventListener('ended', r, { once: true }); see(); });
  /** A clip to its end, unless `stop` says to leave it. */
  const finish = (v, stop) => new Promise((r) => { const see = () => { if (v.ended || stop()) r(); else requestAnimationFrame(see); }; see(); });
  const settled = () => at === want && look === wantLook && (lit === wantLit || !parked());
  async function run() {
    if (busy) return; busy = {};
    try {
      while (!settled() || queued) {
        if (queued) { const name = queued; queued = null; if (at === 'vehicle' && want === at) { await finish(await start(`${name}-${look}`, { seconds: lit ? 0.15 : 0 }), () => want !== at); await rest(lit ? 0.3 : 0.1); } continue; }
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
            const v = await start(`${at}-${to}-${look}`, { from, seconds: from ? 0.3 : 0.12 });
            await finish(v, () => {
              const stopping = PARKED.includes(want);
              v.playbackRate = rate * (stopping ? 1.7 : 1);
              return want === at || want === TWIN[at] || (stopping && (at === 'drive' || at === 'beside'));
            });
            if (v.ended) break;
            from = Math.max(0, reversed(Math.min(v.currentTime, v.duration), /fast|rush/.test(at)));
            [at, to] = [to, at];
          }
          at = to; if (!PARKED.includes(want)) await rest(0); continue;
        }
        lit = wantLit;
        let to = route(at, want), from = 0, seconds = parked() ? (lit ? 0.25 : 0.1) : 0.3;
        for (;;) {
          const pair = parked() && PARKED.includes(to), v = await start(`${lit && pair ? 'lit-' : ''}${at}-${to}-${look}`, { from, seconds });
          // Turned back on the way: the opposite clip takes over at the same picture
          await finish(v, () => { v.playbackRate = rate * (route(at, want) === to || want === to ? 1 : 1.7); return pair && want === at && v.currentTime < v.duration - 0.1; });
          if (pair && want === at && !v.ended) { from = turned(Math.min(v.currentTime, v.duration)); [at, to] = [to, at]; seconds = 0; continue; }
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
    speed(r) { rate = r; front.playbackRate = r; },
    /** seconds: how long the picture before it takes to fade into the clip. */
    async welcome(onUi, uiAt, seconds) {
      while (busy) await new Promise((r) => setTimeout(r, 50));
      busy = {}; look = wantLook; lit = wantLit;
      try { const v = await start(`welcome-${look}`, { seconds }); const ui = uiAt[look]; await shown(v, ui); onUi(); await finish(v, () => false); at = want = 'home'; await rest(0.15); } finally { busy = null; run(); }
    },
    first() { return still(`home-${look}`, 0); },
    /** Once per frame. placeOf(small): left, top and scale of the picture on the screen; small for the driving views of the panel. */
    draw(dt, placeOf) {
      if (!now) return;
      if (fade < 1) { fade = Math.min(1, fade + dt / fadeTime); changed = true; }
      // A video may need a moment for its first frame on the screen: the picture before stays under it until then
      else if (was && (held -= dt) < 0) { hide(was.e); hide(was.ground); was = null; changed = true; }
      const places = [now, was].map((l) => l && placeOf(l.small)), key = places.join();
      if (changed || key !== shownPlace) {
        [now, was].forEach((l, i) => {
          if (!l) return;
          const [x, y, s] = places[i], alpha = i ? 1 : fade * fade * (3 - 2 * fade);
          surface(l.e).style.transform = `translate(${x}px,${y}px) scale(${s})`; show(l.e, alpha);
          l.open = x > 0.5 || y > 0.5 || x + 1920 * s < 1919.5 || y + 720 * s < 719.5;
          if (l.open) show(l.ground, alpha); else hide(l.ground);
          if (l.open) l.ground.style.transform = `translate(${x}px,${y}px) scale(${s})`;
        });
        shownPlace = key; changed = false;
      }
      for (const l of [now, was]) if (l?.open) {
        const part = l.from[0] === l.from[1] || !l.e.duration ? 1 : Math.min(1, l.e.currentTime / l.e.duration);
        if (Math.abs(part - l.mixed) < 0.02 && l.mixed >= 0) continue; l.mixed = part;
        const g = l.ground.getContext('2d'); g.globalAlpha = 1; g.drawImage(l.from[0], 0, 0); if (part) { g.globalAlpha = part; g.drawImage(l.from[1], 0, 0); }
      }
    },
  };
}
