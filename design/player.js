// Plays the rendered clips into one canvas: a frame, a frozen frame to fade from, and a place on the screen.
// The car's app does the same with a video decoder and one textured rectangle.
import { PARKED, route } from './clips.js';
const VERT = 'attribute vec2 q; varying vec2 v; void main(){ v=q; gl_Position=vec4(q*vec2(2.,-2.)+vec2(-1.,1.),0.,1.); }';
const FRAG = `precision highp float; varying vec2 v; uniform sampler2D now,was; uniform float fade; uniform vec3 place;
  // Beyond the picture's upper and lower edge its last row goes on, more and more blurred
  vec3 get(sampler2D t, vec2 u){ float o=max(-u.y,u.y-1.); if(o<=0.) return texture2D(t,u).rgb; vec3 c=vec3(0.); float y=clamp(u.y,.004,.996); for(int i=-5;i<=5;i++) c+=texture2D(t,vec2(clamp(u.x+float(i)*(.004+o*.09),0.,1.),y)).rgb; return c/11.; }
  void main(){ vec2 u=(v*vec2(1920.,720.)-place.xy)/(place.z*vec2(1920.,720.)); gl_FragColor=vec4(fade>=1.?get(now,u):mix(get(was,u),get(now,u),fade),1.); }`;

export async function createPlayer(canvas, look, onProgress = () => {}) {
  const gl = canvas.getContext('webgl', { alpha: false, preserveDrawingBuffer: false }), program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(program, s); }
  gl.linkProgram(program); gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, 'q'); gl.linkProgram(program); gl.useProgram(program); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  // Until the first picture the canvas has the theme's own ground (in the dark theme the opening starts in black)
  gl.clearColor(...(look === 'day' ? [0.851, 0.875, 0.882] : [0, 0, 0]), 1); gl.clear(gl.COLOR_BUFFER_BIT);
  const uni = (n) => gl.getUniformLocation(program, n), U = { now: uni('now'), was: uni('was'), fade: uni('fade'), place: uni('place') };
  const texture = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  let now = texture(), was = texture(), source = null, fresh = false, fade = 1, fadeTime = 0.2, rate = 1, place = [0, 0, 1], dirty = true;

  // Everything is loaded before the first picture: a tap must never wait for a file
  const files = new Map(), list = await (await fetch('media/list.json')).json(); let got = 0;
  const get = async (name) => { const r = await fetch(`media/${name}`); if (!r.ok) throw new Error(`media/${name}`); const b = await r.blob(); onProgress(++got / list.length); return b; };
  await Promise.all(list.map(async (name) => files.set(name.replace(/\.\w+$/, name.endsWith('.webp') ? '.still' : ''), name.endsWith('.webp') ? await createImageBitmap(await get(name)) : URL.createObjectURL(await get(name)))));
  const video = () => Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
  let front = video(), rear = video();

  /** Takes a new picture source; the one before stays as a frozen frame and fades out. */
  function take(next, seconds) {
    [now, was] = [was, now]; source = next; fresh = true; fadeTime = seconds; fade = seconds ? 0 : 1; dirty = true;
  }
  const once = (e, name) => new Promise((r) => e.addEventListener(name, r, { once: true }));
  async function start(name, { loop = false, from = 0, seconds = 0.2 } = {}) {
    const v = rear, url = files.get(name); if (!url) throw new Error(name);
    if (v.src !== url) { v.src = url; await once(v, 'loadeddata'); }
    v.loop = loop; v.playbackRate = rate;
    if (Math.abs(v.currentTime - from) > 0.001) { v.currentTime = from; await once(v, 'seeked'); }
    await v.play(); rear = front; front = v; take(v, seconds); rear.pause();
    return v;
  }
  const still = (name, seconds) => { front.pause(); take(files.get(`${name}.still`), seconds); };

  // The lit charging loop shares the energy camera and all of its transitions.
  const pose = (name) => name === 'charging' ? 'energy' : name;
  let at = 'home', want = 'home', busy = null, wantLook = look, queued = null;
  const rest = async (seconds) => { if (PARKED.includes(at)) still(`${at}-${look}`, seconds); else await start(`${at}-${look}`, { loop: true, seconds }); };
  /** Until the picture of that moment is on the screen: the clock of a video runs ahead when its decoder starts late. */
  const shown = (v, seconds) => new Promise((r) => { const see = (_, m) => { if (v.ended || m?.mediaTime >= seconds) r(); else v.requestVideoFrameCallback(see); }; v.addEventListener('ended', r, { once: true }); see(); });
  /** A clip to its end, unless `stop` says to leave it. */
  const finish = (v, stop) => new Promise((r) => { const see = () => { if (v.ended || stop()) r(); else requestAnimationFrame(see); }; see(); });
  async function run() {
    if (busy) return; busy = {};
    try {
      while (at !== want || look !== wantLook || queued) {
        if (queued) { const name = queued; queued = null; if (at === 'vehicle' && want === at) { await finish(await start(`${name}-${look}`, { seconds: 0 }), () => want !== at); await rest(0.1); } continue; }
        if (at === want) { const t = front.currentTime; look = wantLook; if (PARKED.includes(at)) still(`${at}-${look}`, 0.7); else await start(`${at}-${look}`, { loop: true, from: t % front.duration, seconds: 0.7 }); continue; }
        if (pose(at) === pose(want)) {
          at = want;
          await rest(0.65);
          continue;
        }
        let to = route(pose(at), pose(want)), from = 0, seconds = PARKED.includes(at) ? 0.1 : 0.3;
        at = pose(at);
        for (;;) {
          const v = await start(`${at}-${to}-${look}`, { from, seconds }), pair = PARKED.includes(at) && PARKED.includes(to);
          // Turned back on the way: the reversed clip takes over at the same picture
          await finish(v, () => { v.playbackRate = rate * (route(at, pose(want)) === to || pose(want) === to ? 1 : 1.7); return pair && pose(want) === at && v.currentTime < v.duration - 0.1; });
          if (pair && pose(want) === at && !v.ended) { from = Math.max(0, v.duration - v.currentTime - 1 / 60); [at, to] = [to, at]; seconds = 0; continue; }
          break;
        }
        at = to;
        if (at === want) await rest(PARKED.includes(at) ? 0.15 : 0);
      }
    } finally { busy = null; }
    if (at !== want || look !== wantLook) run();
  }
  const upload = (t, s) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, s); };
  return {
    get state() { return at; }, get resting() { return !busy && PARKED.includes(at) && fade >= 1; }, get busy() { return !!busy; },
    go(state) { if (state === want) return; want = state; run().catch(console.error); },
    look(l) { wantLook = l; run().catch(console.error); },
    blink(name) { queued = name; run().catch(console.error); },
    speed(r) { rate = r; front.playbackRate = r; },
    /** seconds: how long the picture before it takes to fade into the clip. */
    async welcome(onUi, uiAt, seconds) {
      while (busy) await new Promise((r) => setTimeout(r, 50));
      busy = {}; look = wantLook;
      try { const v = await start(`welcome-${look}`, { seconds }); const ui = uiAt[look]; await shown(v, ui); onUi(); await finish(v, () => false); at = want = 'home'; await rest(0.15); } finally { busy = null; run(); }
    },
    first() { still(`home-${look}`, 0); },
    /** Once per frame. place: left, top and scale of the picture on the screen. */
    draw(dt, next) {
      const live = source && source === front && !front.paused;
      if (fade < 1) { fade = Math.min(1, fade + dt / fadeTime); dirty = true; }
      if (next.some((x, i) => Math.abs(x - place[i]) > 1e-4)) { place = next; dirty = true; }
      if (!source || !(live || fresh || dirty)) return;
      if (live || fresh) { upload(now, source); fresh = false; }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, was); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, now);
      gl.uniform1i(U.now, 0); gl.uniform1i(U.was, 1); gl.uniform1f(U.fade, fade * fade * (3 - 2 * fade)); gl.uniform3f(U.place, ...place);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); dirty = false;
    },
  };
}
