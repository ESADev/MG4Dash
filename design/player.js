// Plays the rendered clips into one canvas: a frame, a frozen frame to fade from, and a place on the screen.
// The car's app does the same with a video decoder and one textured rectangle.
import { ENTRY, GEARS, PARKED, beside, loopName, route, turned } from './clips.js';
const VERT = 'attribute vec2 q; varying vec2 v; void main(){ v=q; gl_Position=vec4(q*vec2(2.,-2.)+vec2(-1.,1.),0.,1.); }';
const FRAG = `precision highp float; varying vec2 v; uniform sampler2D now,was; uniform float fade; uniform vec3 place,placeWas;
  // Beyond the picture's upper and lower edge its last row goes on, more and more blurred
  vec3 get(sampler2D t, vec2 u){ float o=max(-u.y,u.y-1.); if(o<=0.) return texture2D(t,u).rgb; vec3 c=vec3(0.); float y=clamp(u.y,.004,.996); for(int i=-5;i<=5;i++) c+=texture2D(t,vec2(clamp(u.x+float(i)*(.004+o*.09),0.,1.),y)).rgb; return c/11.; }
  vec2 at(vec3 p){ return (v*vec2(1920.,720.)-p.xy)/(p.z*vec2(1920.,720.)); }
  void main(){ gl_FragColor=vec4(fade>=1.?get(now,at(place)):mix(get(was,at(placeWas)),get(now,at(place)),fade),1.); }`;

export async function createPlayer(canvas, look, onProgress = () => {}) {
  const gl = canvas.getContext('webgl', { alpha: false, preserveDrawingBuffer: false }), program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(program, s); }
  gl.linkProgram(program); gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, 'q'); gl.linkProgram(program); gl.useProgram(program); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  // Until the first picture the canvas has the theme's own ground (in the dark theme the opening starts in black)
  gl.clearColor(...(look === 'day' ? [0.851, 0.875, 0.882] : [0, 0, 0]), 1); gl.clear(gl.COLOR_BUFFER_BIT);
  const uni = (n) => gl.getUniformLocation(program, n), U = { now: uni('now'), was: uni('was'), fade: uni('fade'), place: uni('place'), placeWas: uni('placeWas') };
  const texture = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  let now = texture(), was = texture(), source = null, fresh = false, fade = 1, fadeTime = 0.2, rate = 1, place = [0, 0, 1], placeWas = place, small = false, smallWas = false, dirty = true;

  // Everything is loaded before the first picture: a tap must never wait for a file
  const files = new Map(), list = await (await fetch('media/list.json')).json(); let got = 0;
  const get = async (name) => { const r = await fetch(`media/${name}`); if (!r.ok) throw new Error(`media/${name}`); const b = await r.blob(); onProgress(++got / list.length); return b; };
  await Promise.all(list.map(async (name) => files.set(name.replace(/\.\w+$/, name.endsWith('.webp') ? '.still' : ''), name.endsWith('.webp') ? await createImageBitmap(await get(name)) : URL.createObjectURL(await get(name)))));
  const video = () => Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
  let front = video(), rear = video(), pace = 0, kmh = ENTRY, wantKmh = ENTRY, gear = 0, lead = 0.1;

  /** Takes a new picture source; the one before stays as a frozen frame and fades out. */
  function take(next, seconds, isSmall = false) {
    smallWas = small; small = isSmall;
    [now, was] = [was, now]; source = next; fresh = true; fadeTime = seconds; fade = seconds ? 0 : 1; dirty = true;
  }
  const once = (e, name) => new Promise((r) => e.addEventListener(name, r, { once: true }));
  /** from: seconds, or with `part` a part of the clip's length. */
  async function start(name, { loop = false, from = 0, part, own = 0, seconds = 0.2 } = {}) {
    const v = rear, url = files.get(name); if (!url) throw new Error(name);
    if (v.src !== url) { v.src = url; await once(v, 'loadeddata'); }
    if (part !== undefined) from = part * v.duration;
    // own: the speed a driving loop was made for. The first one starts at the speed of the clip that led to it, then finds the car's
    if (own && !pace) kmh = ENTRY; pace = own;
    v.loop = loop; v.playbackRate = rate * (pace ? kmh / pace : 1);
    if (Math.abs(v.currentTime - from) > 0.001) { v.currentTime = from; await once(v, 'seeked'); }
    await v.play(); rear = front; front = v; take(v, seconds, beside(name)); rear.pause();
    return v;
  }
  const still = (name, seconds) => { front.pause(); take(files.get(`${name}.still`), seconds); };

  // While the car charges, every parked pose has a lit loop in place of its still, and the moves between them are lit too.
  let at = 'home', want = 'home', busy = null, wantLook = look, lit = false, wantLit = false, queued = null;
  const parked = () => PARKED.includes(at);
  /** The gear for the car's speed; the one in use stays until the speed is clearly past it. */
  const rightGear = () => {
    const all = GEARS[at], fits = (g) => wantKmh <= all[g] * 1.05 && (g === 0 || wantKmh > all[g - 1] * 0.95);
    if (pace && all[gear] === pace && fits(gear)) return gear;
    const g = all.findIndex((v) => wantKmh <= v); return g < 0 ? all.length - 1 : g;
  };
  const part = () => (front.currentTime / front.duration) % 1 || 0;
  /** The driving loop for the state and the speed. Going on: from the moment the one before will show when this one is ready. */
  const drive = async (seconds, going) => {
    gear = rightGear(); const own = GEARS[at][gear], began = performance.now();
    await start(`${loopName(at, gear)}-${look}`, { loop: true, own, seconds, part: going ? (part() + lead * front.playbackRate / front.duration) % 1 : 0 });
    if (going) lead = Math.min(0.4, (performance.now() - began) / 1000);
  };
  const rest = async (seconds, going = false) => {
    if (!parked()) await drive(seconds, going);
    else if (!lit) still(`${at}-${look}`, seconds);
    else await start(`lit-${at}-${look}`, { loop: true, part: going ? part() : 0, seconds });
  };
  /** Until the picture of that moment is on the screen: the clock of a video runs ahead when its decoder starts late. */
  const shown = (v, seconds) => new Promise((r) => { const see = (_, m) => { if (m?.mediaTime >= seconds) r(); else v.requestVideoFrameCallback(see); }; v.addEventListener('ended', r, { once: true }); see(); });
  /** A clip to its end, unless `stop` says to leave it. */
  const finish = (v, stop) => new Promise((r) => { const see = () => { if (v.ended || stop()) r(); else requestAnimationFrame(see); }; see(); });
  const settled = () => at === want && look === wantLook && (parked() ? lit === wantLit : rightGear() === gear);
  async function run() {
    if (busy) return; busy = {};
    try {
      while (!settled() || queued) {
        if (queued) { const name = queued; queued = null; if (at === 'vehicle' && want === at) { await finish(await start(`${name}-${look}`, { seconds: lit ? 0.15 : 0 }), () => want !== at); await rest(lit ? 0.3 : 0.1); } continue; }
        if (at === want) {
          // Another theme shows the same moment of the loop
          const going = !parked() || (lit && wantLit), shift = look === wantLook && !parked();
          look = wantLook; lit = wantLit; await rest(shift ? 0.12 : 0.7, going); continue;
        }
        if (!parked() && !PARKED.includes(want)) {
          // Another speed, or Android Auto opened or closed on the way: the other loop goes on from the same moment
          const seconds = beside(at) === beside(want) ? 0.9 : 0.45;
          at = want; await drive(seconds, true); continue;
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
  const upload = (t, s) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, s); };
  return {
    get state() { return at; }, get resting() { return !busy && PARKED.includes(at) && fade >= 1; }, get busy() { return !!busy; },
    go(state, charge) { if (state === want && charge === wantLit) return; want = state; wantLit = charge; run().catch(console.error); },
    look(l) { wantLook = l; run().catch(console.error); },
    blink(name) { queued = name; run().catch(console.error); },
    speed(r) { rate = r; front.playbackRate = r * (pace ? kmh / pace : 1); },
    /** The car's speed in km/h. A crawl still moves a little, so that the picture never seems stuck. */
    drive(v) { wantKmh = Math.min(260, Math.max(12, v)); },
    /** seconds: how long the picture before it takes to fade into the clip. */
    async welcome(onUi, uiAt, seconds) {
      while (busy) await new Promise((r) => setTimeout(r, 50));
      busy = {}; look = wantLook; lit = wantLit;
      try { const v = await start(`welcome-${look}`, { seconds }); const ui = uiAt[look]; await shown(v, ui); onUi(); await finish(v, () => false); at = want = 'home'; await rest(0.15); } finally { busy = null; run(); }
    },
    first() { still(`home-${look}`, 0); },
    /** Once per frame. placeOf(small): left, top and scale of the picture on the screen; small for the driving views of the panel. */
    draw(dt, placeOf) {
      const next = [...placeOf(small), ...placeOf(smallWas)], old = [...place, ...placeWas];
      if (pace && !busy && !parked() && rightGear() !== gear) run().catch(console.error);
      if (pace) {
        kmh += (wantKmh - kmh) * (1 - Math.exp(-dt * rate * 4));
        // The decoder is only told of a change that can be seen
        const r = rate * kmh / pace; if (Math.abs(r / front.playbackRate - 1) > 0.02) front.playbackRate = r;
      }
      const live = source && source === front && !front.paused;
      if (fade < 1) { fade = Math.min(1, fade + dt / fadeTime); dirty = true; }
      if (next.some((x, i) => Math.abs(x - old[i]) > 1e-4)) { place = next.slice(0, 3); placeWas = next.slice(3); dirty = true; }
      if (!source || !(live || fresh || dirty)) return;
      if (live || fresh) { upload(now, source); fresh = false; }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, was); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, now);
      gl.uniform1i(U.now, 0); gl.uniform1i(U.was, 1); gl.uniform1f(U.fade, fade * fade * (3 - 2 * fade)); gl.uniform3f(U.place, ...place); gl.uniform3f(U.placeWas, ...placeWas);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); dirty = false;
    },
  };
}
