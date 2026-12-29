// The car's studio: one car, two lights (day and night), one camera pose per screen.
import * as THREE from 'three';
import { wheel as luxuryWheel } from './wheel.js';
import { OVERSCAN, HOME_Y, LAP, QUICK_LAP, VIEW } from './clips.js';

export const W = 1920, H = 720;
/** az: 0 looks at the nose, 90 at the car's left side, 180 at the tail. h: metres from the top to the bottom of the screen at the car.
 *  fov: vertical field of view. x, y: where the middle of the car's picture falls.
 *  sun: turns the lights, so that the long roof light does not mirror itself in the roof seen from above. */
const home = { ...VIEW.home, x: 960, y: HOME_Y, ty: 0.62 };
const rear = { ...home, az: 180, el: 5 };
export const POSES = {
  front: { az: 0, el: 2.5, h: 2.57, x: 960, y: 370, ty: 0.62, fov: 22 },
  home, rear,
  climate: { az: 14, el: 24, h: 3.97, x: 540, y: 372, ty: 0.7, fov: 22 },
  energy: { az: 126, el: 11, h: 3.81, x: 680, y: 370, ty: 0.65, fov: 22 },
  vehicle: { az: 180, el: 82, h: 5.4, x: 705, y: 325, ty: 0.62, fov: 22, sun: 0.9 },
  fast: { ...rear, ...VIEW.fast },
  settings: { az: 58, el: 9, h: 4.28, x: 560, y: 360, ty: 0.62, fov: 22 },
};
const WHEELS = [[-1, 0.351, -1.271], [1, 0.351, -1.271], [-1, 0.373, 1.459], [1, 0.373, 1.459]];
export const ANCHORS = {
  fl: WHEELS[0], fr: WHEELS[1], rl: WHEELS[2], rr: WHEELS[3],
  port: [-0.9, 0.94, 1.72], glass: [0, 1.2, -0.55], tyreL: [-0.8, 0, 2.1], tyreR: [0.8, 0, 2.1] };

/**
 * New normals: faces that meet at less than the crease angle share one (weighted by their area), sharper edges stay
 * sharp. The model's own ones were blended over every edge when it was simplified, which made its panels look molten.
 */
function crease(v, count, degrees) {
  const limit = Math.cos(THREE.MathUtils.degToRad(degrees)), faces = count / 3, area = new Float32Array(count), unit = new Float32Array(count), at = new Map(), corner = new Int32Array(count);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), lists = [];
  for (let f = 0; f < faces; f++) {
    const i = f * 24;
    a.fromArray(v, i); b.fromArray(v, i + 8).sub(a); c.fromArray(v, i + 16).sub(a); b.cross(c);
    // The winding is not trusted: the old normals say which side is out
    if (b.x * (v[i + 3] + v[i + 11] + v[i + 19]) + b.y * (v[i + 4] + v[i + 12] + v[i + 20]) + b.z * (v[i + 5] + v[i + 13] + v[i + 21]) < 0) b.negate();
    b.toArray(area, f * 3); b.normalize().toArray(unit, f * 3);
    for (let j = 0; j < 3; j++) {
      const s = i + j * 8, key = `${Math.round(v[s] * 5)},${Math.round(v[s + 1] * 5)},${Math.round(v[s + 2] * 5)}`;
      let n = at.get(key); if (n === undefined) { n = lists.length; at.set(key, n); lists.push([]); }
      lists[n].push(f); corner[f * 3 + j] = n;
    }
  }
  for (let f = 0; f < faces; f++) for (let j = 0; j < 3; j++) {
    a.set(0, 0, 0);
    for (const o of lists[corner[f * 3 + j]]) if (unit[f * 3] * unit[o * 3] + unit[f * 3 + 1] * unit[o * 3 + 1] + unit[f * 3 + 2] * unit[o * 3 + 2] >= limit) { a.x += area[o * 3]; a.y += area[o * 3 + 1]; a.z += area[o * 3 + 2]; }
    a.normalize().toArray(v, f * 24 + j * 8 + 3);
  }
}

/** The mesh as connected pieces of one palette cell, each with its bounds. */
function pieces(v, count) {
  const parent = [], ids = new Map(), find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  const first = new Int32Array(count / 3), out = new Map();
  for (let t = 0; t < count; t += 3) {
    const i = t * 8, cell = `${Math.floor((v[i + 6] + v[i + 14] + v[i + 22]) / 3 * 16)},${Math.floor((v[i + 7] + v[i + 15] + v[i + 23]) / 3 * 16)}`;
    let a = -1;
    for (let j = 0; j < 3; j++) {
      const s = i + j * 8, key = `${Math.round(v[s] * 5)},${Math.round(v[s + 1] * 5)},${Math.round(v[s + 2] * 5)}|${cell}`;
      let n = ids.get(key); if (n === undefined) { n = parent.length; parent.push(n); ids.set(key, n); }
      if (a < 0) first[t / 3] = a = find(n); else parent[find(n)] = find(a);
    }
    first[t / 3] = a; out[t] = cell;
  }
  const groups = new Map();
  for (let t = 0; t < count; t += 3) {
    const root = find(first[t / 3]); let g = groups.get(root);
    if (!g) groups.set(root, g = { cell: out[t], list: [], lo: [9, 9, 9], hi: [-9, -9, -9] });
    g.list.push(t);
    for (let j = 0; j < 3; j++) { const s = (t + j) * 8, p = [v[s] / 1000, -v[s + 2] / 1000, v[s + 1] / 1000]; for (let k = 0; k < 3; k++) { g.lo[k] = Math.min(g.lo[k], p[k]); g.hi[k] = Math.max(g.hi[k], p[k]); } }
  }
  return [...groups.values()];
}
function kindOf({ cell, lo, hi, list }) {
  const front = hi[2] < -1.4, wide = hi[0] - lo[0];
  if (cell === '1,2') return wide < 0.04 && front ? 'rest' : 'paint';
  if (cell === '14,0' && hi[1] > 1.5) return 'paint'; // the roof panel, black in the model
  if (cell === '7,0') return 'glass';
  if (cell === '0,1') return 'tyre';
  if (cell === '8,0' && front && lo[1] > 0.7) return 'lens';
  if (cell === '3,2' && front && hi[1] > 0.85 && wide < 0.045) return 'park'; // the six slanted strips
  if (cell === '3,2' && front) return 'lampoff';
  if (cell === '0,2' && lo[2] > 1.6) return 'tail';
  if (cell === '2,2' && lo[2] > 1.5) return 'lens';
  if (cell === '1,1' && (hi[2] < -2 || lo[2] > 2) && wide < 0.15) return 'badge';
  if (cell === '3,0' && Math.max(Math.abs(lo[0]), Math.abs(hi[0])) < 0.76 && lo[2] > -0.9 && hi[2] < 1.5 && lo[1] > 0.3 && hi[1] < 1.38) return list.length > 1200 ? 'helm' : hi[1] < 1.16 && wide < 0.09 ? 'rest' : 'seat';
  return 'rest';
}

async function parts() {
  const data = await (await fetch('local/car.meshbin')).arrayBuffer();
  const view = new DataView(data), count = view.getUint32(16, true), first = 56 + 36 * view.getUint32(20, true);
  const v = new Float32Array(data.slice(first, first + count * 32)), kinds = {};
  // The model file is a mirror image (its badge reads backwards): turn it back, corners in the other order
  for (let i = 0; i < v.length; i += 8) { v[i] *= -1; v[i + 3] *= -1; }
  for (let i = 0; i < v.length; i += 24) { const b = v.slice(i + 8, i + 16); v.copyWithin(i + 8, i + 16, i + 24); v.set(b, i + 16); }
  crease(v, count, Number(new URLSearchParams(location.search).get('crease') ?? 32));
  for (const piece of pieces(v, count)) {
    const kind = kindOf(piece);
    for (const t of piece.list) {
      const i = t * 8, mid = (k) => (v[i + k] + v[i + 8 + k] + v[i + 16 + k]) / 3000, x = mid(0), y = -mid(2), z = mid(1);
      const w = kind === 'tyre' || kind === 'rest' ? WHEELS.findIndex((a) => x * a[0] > 0.6 && Math.hypot(y - a[1], z - a[2]) < 0.352) : -1;
      if (w >= 0 && kind === 'rest') continue; // the model's own rims are another version's
      (kinds[w < 0 ? kind : kind + w] ??= []).push(t);
    }
  }
  return Object.entries(kinds).map(([kind, list]) => {
    const p = new Float32Array(list.length * 9), n = p.slice(), uv = new Float32Array(list.length * 6);
    list.forEach((t, k) => { for (let j = 0; j < 3; j++) {
      const s = (t + j) * 8, d = (k * 3 + j) * 3;
      p.set([v[s] / 1000, -v[s + 2] / 1000, v[s + 1] / 1000], d);
      n.set([v[s + 3], -v[s + 5], v[s + 4]], d);
      uv.set([v[s + 6], v[s + 7]], (k * 3 + j) * 2);
    } });
    const g = new THREE.BufferGeometry(), wheel = WHEELS[kind.at(-1)];
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (wheel) g.translate(0, -wheel[1], -wheel[2]);
    return [kind, g, wheel];
  });
}

const LOOK = {
  day: { zenith: 0xb6b6b6, horizon: 0xfafafa, floor: 0xdbdbdb, key: 2.6, env: 1.15, shadow: 0.8, mirror: 0.66, lamp: 0 },
  night: { zenith: 0x141414, horizon: 0x424242, floor: 0x252525, key: 1.1, env: 1.9, shadow: 0.85, mirror: 0.72, lamp: 1 },
};

/** Soft boxes reflected by the paint: a long roof light, two side strips and a low rim. */
function studio(renderer, night) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(night ? 0x252525 : 0x5b5b5b);
  const box = (w, h, x, y, z, power, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0.5, 0); s.add(m);
  };
  if (night) {
    box(2.2, 14, 0, 9, 0, 9, 0xeaeaea); box(14, 0.7, -10, 3.6, 0, 9, 0xe1e1e1); box(1, 6, 7, 4, 9, 4, 0xededed); box(8, 0.5, 0, 2.4, -11, 6, 0xeaeaea);
  } else {
    box(5, 16, 0, 10, 0, 5); box(18, 1.8, -12, 4.6, 0, 6, 0xf4f4f4); box(16, 2, 0, 3.6, -13, 4, 0xf7f7f7); box(12, 3, 12, 5, 4, 3.4, 0xe7e7e7);
  }
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 32), new THREE.MeshBasicMaterial({ color: night ? 0x101010 : 0xa2a2a2 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.4; s.add(floor);
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, 0.015).texture;
  g.dispose();
  return t;
}

const glow = (stops, w = 256, h = 256) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'), g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  stops.forEach(([a, col]) => g.addColorStop(a, col)); x.fillStyle = g; x.fillRect(0, 0, w, h);
  return new THREE.CanvasTexture(c);
};

/** The six strips of the lamp, lit from the badge outwards as `run` goes from 0 to 1. */
function strips() {
  const m = new THREE.MeshStandardMaterial({ color: 0xc9d3d8, roughness: 0.4, emissive: 0xe6f1ff });
  m.userData.run = { value: 1 };
  m.onBeforeCompile = (s) => {
    s.uniforms.run = m.userData.run;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float across;').replace('#include <begin_vertex>', '#include <begin_vertex>\nacross=abs(position.x);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float across; uniform float run;').replace('#include <emissivemap_fragment>', 'float edge=mix(.55,.90,run); totalEmissiveRadiance*=1.-smoothstep(edge-.03,edge,across); totalEmissiveRadiance*=1.+2.5*smoothstep(edge-.09,edge-.03,across)*step(run,.999);');
  };
  return m;
}

/** The light upholstery: cream shell, dark fabric in the middle, a red band across the shoulders. */
function upholstery() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 q;').replace('#include <begin_vertex>', '#include <begin_vertex>\nq=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 q;').replace('#include <color_fragment>', `
      float side=abs(abs(q.x)-(q.z>.45?.35:(q.x<0.?.348:.39)));
      vec3 cream=vec3(.56,.52,.45), cloth=vec3(.055,.056,.06), red=vec3(.55,.045,.02);
      float dip=side*side*1.3; float head=step(1.165,q.y), mid=1.-smoothstep(.135,.142,side);
      vec3 c=mix(cream,cloth,mid*(1.-smoothstep(1.060-dip,1.064-dip,q.y)));
      c=mix(c,red,mid*step(1.062-dip,q.y)*step(q.y,1.092-dip));
      diffuseColor.rgb=mix(c,cream,head);`);
  };
  return m;
}

/** A dark plate with grey lettering, slanted, between two sets of racing stripes. */
async function plate() {
  const text = 'MASHALLAH', font = "italic 700 152px 'Chakra Petch'";
  await document.fonts.load(font, text);
  const c = Object.assign(document.createElement('canvas'), { width: 1040, height: 224 }), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 224); g.addColorStop(0, '#202427'); g.addColorStop(1, '#141719'); x.fillStyle = g; x.fillRect(0, 0, 1040, 224);
  x.strokeStyle = '#3b4146'; x.lineWidth = 6; x.beginPath(); x.roundRect(9, 9, 1022, 206, 22); x.stroke();
  const stripe = (at, w, color) => { x.fillStyle = color; x.beginPath(); x.moveTo(at + 44, 40); x.lineTo(at + 44 + w, 40); x.lineTo(at + w, 184); x.lineTo(at, 184); x.fill(); };
  stripe(44, 26, '#7c2420'); stripe(88, 14, '#4a5157'); stripe(118, 7, '#4a5157');
  stripe(926, 26, '#7c2420'); stripe(898, 14, '#4a5157'); stripe(880, 7, '#4a5157');
  x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.letterSpacing = '6px';
  x.fillStyle = '#a7afb4'; x.fillText(text, 520, 120, 690);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.112), new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.2 }));
}

const rnd = (n) => { const x = Math.sin(n * 78.233 + 4.1) * 43758.5453; return x - Math.floor(x); };

export async function createStage(canvas, { size = 1, soft = 2 } = {}) {
  const scale = size * soft, w = W * size, h = H * size;
  const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true });
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const big = new THREE.WebGLRenderTarget(W * scale, H * scale, { depthTexture: new THREE.DepthTexture(W * scale, H * scale), type: THREE.HalfFloatType, samples: 4 });
  const envs = [studio(renderer, false), studio(renderer, true)];
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(22, W / H, 0.1, 200);
  const palette = await new THREE.TextureLoader().loadAsync('local/andes_grey.png');
  palette.colorSpace = THREE.SRGBColorSpace; palette.flipY = false; palette.magFilter = palette.minFilter = THREE.NearestFilter; palette.generateMipmaps = false;
  const mats = {
    paint: new THREE.MeshPhysicalMaterial({ color: 0x3d4043, metalness: 0.5, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.16 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x10171b, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.9, envMapIntensity: 0.4, depthWrite: false }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x1a2024, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.3, depthWrite: false }),
    park: strips(),
    lampoff: new THREE.MeshStandardMaterial({ color: 0x59636a, metalness: 0.6, roughness: 0.25 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x5a0d0d, roughness: 0.3, emissive: 0xff1a12, side: THREE.DoubleSide }),
    badge: new THREE.MeshStandardMaterial({ color: 0xc3c7ca, metalness: 0.55, roughness: 0.3, side: THREE.DoubleSide }),
    helm: new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.6, side: THREE.DoubleSide }),
    seat: upholstery(),
    lining: new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 1, side: THREE.BackSide }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 }),
    rest: new THREE.MeshStandardMaterial({ map: palette, roughness: 0.4, metalness: 0.1, side: THREE.DoubleSide }),
  };
  const geometries = await parts(), wheels = [];
  const build = () => {
    const g = new THREE.Group();
    for (const [kind, geometry, wheel] of geometries) {
      const m = new THREE.Mesh(geometry, mats[kind.replace(/\d/, '')]);
      if (kind === 'glass' || kind === 'lens') m.renderOrder = 3;
      if (wheel) { m.position.set(0, wheel[1], wheel[2]); wheels.push(m); }
      g.add(m);
      if (wheel) {
        const p = geometry.getAttribute('position'); let rim = 9, out = 0;
        for (let i = 0; i < p.count; i++) { rim = Math.min(rim, Math.hypot(p.getY(i), p.getZ(i))); out = Math.max(out, Math.abs(p.getX(i))); }
        const w = luxuryWheel(), face = new THREE.Group();
        w.scale.setScalar(rim + 0.006); w.rotation.y = wheel[0] * Math.PI / 2; w.position.x = wheel[0] * (out - 0.03);
        face.position.copy(m.position); face.add(w); g.add(face); wheels.push(face);
        console.log('rim', kind, rim.toFixed(3), out.toFixed(3));
      }
    }
    return g;
  };
  const car = build(), mirror = build();
  mirror.traverse((m) => { if (m.isMesh && m.renderOrder === 3) m.renderOrder = -1; });
  // The cabin the model lacks: roof lining and doors seen from inside, floor, dashboard, rear bench
  const box = (w, h, d, x, y, z, mat, tilt = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.x = tilt; car.add(m); };
  const dark = new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.95 }), cream = new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 0.8 });
  car.add(new THREE.Mesh(geometries.find(([k]) => k === 'paint')[1], mats.lining));
  box(1.44, 0.05, 3.2, 0, 0.36, 0.3, dark); box(1.42, 0.3, 0.42, 0, 0.84, -0.86, dark); box(1.24, 0.16, 0.5, 0, 0.6, 0.82, cream); box(1.24, 0.5, 0.13, 0, 0.8, 1.04, cream, 0.2);
  box(0.27, 0.15, 0.03, 0, 1.04, -0.66, new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.2 }), -0.1);
  const hit = (x, y, from) => { const ray = new THREE.Raycaster(new THREE.Vector3(x, y, from), new THREE.Vector3(0, 0, -Math.sign(from))); return ray.intersectObject(car, true)[0].point; };
  car.updateMatrixWorld(true);
  for (const [y, from] of [[0.47, -5], [0.975, 5]]) {
    const p = await plate(), a = hit(0, y - 0.045, from), b = hit(0, y + 0.045, from), s = Math.sign(from);
    p.position.set(0, y, (s < 0 ? Math.min(a.z, b.z) : Math.max(a.z, b.z)) + s * 0.012); if (s < 0) p.rotation.y = Math.PI;
    car.add(p);
  }
  // The body leans on its springs, the wheels stay on the road. It turns about a point low between the axles.
  const bodies = [car, mirror].map((g) => {
    const body = new THREE.Group(), pivot = new THREE.Group(); body.position.set(0, 0.35, 0.3); pivot.position.copy(body.position).negate();
    for (const m of [...g.children]) if (!wheels.includes(m)) pivot.add(m);
    body.add(pivot); g.add(body); return body;
  });
  mirror.scale.y = -1;
  scene.add(car, mirror);

  const val = (value) => ({ value });
  const u = { zenith: val(new THREE.Color()), horizon: val(new THREE.Color()), floor: val(new THREE.Color()), mirror: val(0.8), night: val(0), move: val(0), road: val(0), fast: val(0), rush: val(0), pixelSize: val(0), front: val(0), aside: val(0), gates: val(1), open: val(0), light: val(1), tail: val(0), mid: val(960), half_: val(460) };
  const pos = 'varying vec3 p; void main(){ p=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }';
  const shared = `varying vec3 p; uniform vec3 zenith,horizon,floorColor; uniform float mirror,night,move,road,fast,rush,pixelSize,front,aside,gates,open,light,tail,mid,half_,accent;
    vec2 pixel(){ return gl_FragCoord.xy/${scale.toFixed(3)}; }
    // Respect the margins used for the controls. The open view has none: the panel cuts it wherever it ends.
    float veil(){ vec2 f=pixel(); return open>0.?1.:(1.-smoothstep(half_*.72,half_*1.02,abs(f.x-mid)))*mix(.12,1.,smoothstep(105.,215.,f.y)); }
    vec3 windBackdrop(){
      vec2 v=(pixel()-vec2(960.,mix(385.,455.,open)))/mix(vec2(760.,430.),vec2(640.,360.),open);
      float body=exp(-dot(v,v)*1.3);
      vec3 edge=mix(vec3(.80),vec3(.012),night);
      vec3 centre=mix(vec3(1.8),vec3(.072),night);
      // A soft bloom around the silhouette.
      vec2 plume=v*vec2(1.9,1.5);
      vec3 glow=mix(vec3(.05,.03,.025),vec3(.018,.003,.002),night);
      return (mix(edge,centre,body)+fast*glow*exp(-dot(plume,plume)))*light;
    }`;
  const us = { ...u, floorColor: u.floor, accent: val(0) };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: us, vertexShader: pos,
    fragmentShader: shared + `void main(){
      vec3 studio=mix(horizon,zenith,smoothstep(0.,.34,normalize(p).y));
      gl_FragColor=vec4(mix(studio,windBackdrop(),fast),1.);
    }` }));
  sky.renderOrder = -2;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(178, 128), new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    uniforms: { ...us, phase: val(-1) }, vertexShader: pos,
    fragmentShader: shared + `uniform float phase;
    void main(){
      float r=length(p.xz);
      vec3 studio=mix(floorColor,horizon,smoothstep(3.,34.,r));
      float contact=exp(-dot(p.xz*vec2(.56,.26),p.xz*vec2(.56,.26)));
      float tailLight=smoothstep(1.9,3.,p.z)*exp(-max(p.z-2.1,0.)*.85);
      float lampX=(abs(p.x)-.63)/.38;
      tailLight*=exp(-lampX*lampX);
      vec3 color=studio;
      float opacity=mix(mirror,1.,smoothstep(2.2,6.,r));
      if(fast>0.){
        vec3 matte=windBackdrop()*(1.-.42*contact);
        matte+=vec3(1.,.04,.025)*tail*tailLight*(.07+.62*accent);
        matte*=1.-vec3(0.,.26,.28)*tailLight*accent;
        // Glints on the ground give the eye a near, fast reference against the distant gates.
        // Offset the two sides. Both spacings divide the lap, including at the cut.
        float side=step(0.,p.x), x=abs(p.x), along=p.z-move;
        float lane=abs(x-1.68), grain=abs(x-2.27);
        float pulse=abs(fract(along/18.+side*.37)-.5);
        float fine=abs(fract(along/12.+side*.61)-.5);
        float aa=clamp(fwidth(p.z),.02,.9);
        float edge=(1.-smoothstep(.012,.042,lane))*(1.-smoothstep(.12,.19+aa*.1,pulse));
        float fleck=(1.-smoothstep(.015,.06,grain))*(1.-smoothstep(.045,.19+aa*.15,fine));
        float wash=exp(-lane*9.-pulse*5.);
        float reach=fast*smoothstep(-49.,-12.,p.z)*(1.-smoothstep(14.,21.,p.z));
        vec3 paint=mix(vec3(.10),vec3(.88),night);
        vec3 ember=mix(paint,vec3(1.,.045,.018),accent);
        matte=mix(matte,ember,reach*(edge*mix(.59,.38,night)+wash*.20));
        matte=mix(matte,paint,fleck*mix(.44,.25,night)*reach);
        color=mix(studio,matte,fast);
        opacity=mix(opacity,1.,fast);
      }
      if(phase>=0.){
        // Overlapping pools of light fall away without a visible boundary.
        float wave=pow(.5+.5*cos(6.283185*(p.z/5.-phase)),4.);
        // Daylight swallows the glow, so by day it reaches further and is denser.
        vec2 pool=p.xz*mix(vec2(.60,.31),vec2(.80,.39),night);
        vec2 front=(p.xz+vec2(.28,1.2))*vec2(1.1,.90);
        vec2 rear=(p.xz-vec2(.18,1.32))*vec2(.98,.84);
        float field=exp(-dot(pool,pool)*1.28);
        float wash=exp(-dot(front,front))+exp(-dot(rear,rear));
        float power=field*(.88+.92*wave)+wash*(.46+.48*wave);
        vec3 green=mix(vec3(.004,.80,.30),vec3(.005,.89,.39),night);
        color=mix(color,green,1.-exp(-power*mix(2.7,.86,night)));
        color+=vec3(.04,.70,.30)*power*(.22+.21*wave);
      }
      gl_FragColor=vec4(color,opacity);
    }` }));
  ground.rotation.x = -Math.PI / 2;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 5.9), new THREE.MeshBasicMaterial({ map: glow([[0, 'rgba(0,0,0,1)'], [0.5, 'rgba(0,0,0,.86)'], [0.75, 'rgba(0,0,0,.3)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.004; shadow.renderOrder = 1;
  scene.add(sky, ground, shadow);

  // Wind moves around the fixed car. The paths wrap over a lap and fade before both ends.
  const moving = (geometry, count, seed, vertex, fragment) => {
    const m = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: us,
      vertexShader: `attribute vec4 seed; varying vec3 p; varying vec4 s; varying vec3 l; uniform float move,fast,rush,pixelSize,front,night,open; void main(){
        s=seed; l=position; vec3 q; ${vertex}
        p=q; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
      }`,
      fragmentShader: shared.replace('varying vec3 p;', 'varying vec3 p; varying vec4 s; varying vec3 l;') + `void main(){ ${fragment} }` }), count);
    const seeds = Float32Array.from({ length: count * 4 }, (_, i) => seed(Math.floor(i / 4), i % 4));
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    m.frustumCulled = false; m.renderOrder = 2; scene.add(m); return m;
  };
  // Speed lines on every side of the car: a tunnel, not a road. They turn their flat side to the camera, pass once, twice or
  // three times per lap, and grow longer with the speed.
  const LINES = 1240;
  const wind = moving(new THREE.PlaneGeometry(1, 1), LINES, (i, c) => [(i * 0.61803) % 1, rnd(i * 4 + 1), rnd(i * 4 + 2), rnd(i * 4 + 3)][c], `
    float a=seed.x*6.283185, pass=1.+floor(seed.w*2.99);
    float r=2.3+pow(seed.y,1.5)*11.;
    float span=mix(1.6,9.,rush)*(1.+.8*fast)*(.5+seed.w)*pass*.6;
    float z=mod(seed.z*${LAP}.+move*pass,${LAP}.)-${LAP / 2}.+position.y*span;
    vec3 c=vec3(cos(a)*r,.9+sin(a)*r,z);
    vec3 wide=normalize(cross(vec3(0.,0.,1.),cameraPosition-c));
    float away=distance(cameraPosition,c);
    q=c+wide*position.x*max(mix(.016,.05,seed.y*seed.y)*mix(1.,1.5,rush)*mix(1.7,1.,night),away*pixelSize*1.5);
  `, `
    // None is drawn over the car itself
    vec2 f=(pixel()-vec2(960.+aside,${H - HOME_Y}.))*mix(1.,${OVERSCAN},open)/mix(vec2(415.,215.),vec2(240.,180.),fast);
    float hole=smoothstep(.75,1.35,length(f)), over=mix(p.z>-2.?hole:1.,p.z<2.?hole:1.,front);
    // One that brushes the lens would be a bar across the picture
    float close=smoothstep(1.6,4.5,distance(cameraPosition,p));
    float ends=close*smoothstep(-46.,-14.,p.z)*(1.-smoothstep(24.,46.,p.z));
    float t=l.y+.5, tip=smoothstep(0.,.7,t)*(1.-smoothstep(.86,1.,t));
    float aa=max(.08,fwidth(l.x)*.6);
    float stroke=(1.-smoothstep(.5-aa,.5,abs(l.x)))*min(1.,.7/aa);
    float tone=fract(s.y*7.+s.w*3.);
    vec3 tint=mix(mix(vec3(.05),vec3(.30),tone),mix(vec3(.45),vec3(1.7),tone*tone),night);
    // As the lens tightens, more of the passing lines pick up the colour of the tail lamps.
    float red=fast*smoothstep(.92-.26*accent,.95-.26*accent,tone);
    tint=mix(tint,vec3(1.3,.05,.03),red*mix(.6,.95,accent));
    float opacity=mix(mix(.36,.11,night),mix(.44,.16,night),rush);
    gl_FragColor=vec4(tint*light,stroke*tip*ends*over*mix(veil(),1.,.35)*smoothstep(.4,1.,road)*opacity*(1.+.85*red*accent));
  `);
  // Gates come out of the distance. Perspective alone makes them expand.
  // Each: metre of the quick lap at which it meets the car, shape (ring, square, triangle), size, and pace against the car. All share one axis.
  // 1 would stand still; all of them rush towards us, each at a pace of its own, or they would seem slow beside the lines. Each one passes once per quick lap.
  const GATES = [[5, 2, 1.05, 3], [31, 1, 1.7, 2.4], [46, 0, 1.15, 3.6], [77, 2, 1.5, 2.8], [92, 0, 2, 2.2], [121, 1, 0.82, 3.8], [139, 2, 1.9, 3],
    [168, 0, 0.85, 4], [176, 1, 1.4, 2.6], [207, 0, 1.45, 3.2], [229, 2, 1.15, 3.7], [243, 1, 2, 2.5], [272, 0, 0.95, 3.4], [281, 2, 1.7, 2.3],
    [312, 0, 1.8, 3], [333, 1, 1, 3.9], [347, 2, 1.3, 2.7], [371, 0, 1.2, 3.5], [396, 1, 1.6, 2.9], [414, 2, 0.98, 3.3]], TRAIL = 4;
  const passing = (at, pace, move) => { const lap = QUICK_LAP * pace, z = (move - at) * pace + lap / 2; return ((z % lap) + lap) % lap - lap / 2; };
  const gate = moving(new THREE.PlaneGeometry(1, 1), GATES.length * TRAIL, (i, c) => { const [at, shape, size, pace] = GATES[i % GATES.length]; return [shape + 4 * Math.floor(i / GATES.length), pace, at, size][c]; }, `
    // Two values share a number where four are not enough
    float shape=mod(seed.x,4.), trail=floor(seed.x/4.)/${TRAIL - 1}., size=seed.w;
    float lap=${QUICK_LAP}.*seed.y, z=mod((move-seed.z)*seed.y+lap*.5,lap)-lap*.5;
    s=vec4(shape,trail,size,smoothstep(-172.,-105.,z)); l.z=z;
    q=vec3(position.xy*8.*size+vec2(0.,.95),z-trail*2.2*seed.y);
  `, `
    vec2 g=l.xy*8.; float d;
    if(s.x<.5) d=length(g)-2.35;
    else if(s.x<1.5) d=max(abs(g.x),abs(g.y))-2.1;
    else d=max(-g.y,dot(vec2(abs(g.x),g.y),vec2(.8660254,.5)))-1.62;
    d=abs(d);
    // A short exposure: soften the outline in proportion to how fast it crosses the screen.
    float px=max(fwidth(d),.0001), near=smoothstep(-34.,5.,l.z);
    float blur=.8*length(g)/max(2.,cameraPosition.z-p.z);
    float wide=.048, feather=max(blur,px);
    float line=(1.-smoothstep(max(0.,wide-feather*.45),wide+feather,d))*min(1.,wide*2./feather+.2);
    float halo=exp(-d*mix(9.,5.,night))*mix(.07,.10,night);
    float gone=1.-smoothstep(13.,20.,l.z);
    float ghost=s.y>0.?(1.-.85*s.y)*.36*near:1.;
    vec3 ink=s.x>1.5?mix(vec3(.80,.10,.08),vec3(1.1,.09,.06),night):mix(vec3(.16),vec3(.72),night);
    ink=mix(ink,vec3(1.1,.045,.025),accent*s.y);
    float fade=s.w*mix(.54,.29,night)*gone*ghost*gates;
    float margin=open>0.?1.:1.-.78*smoothstep(half_*.72,half_*1.1,abs(pixel().x-mid));
    gl_FragColor=vec4(ink*light,min(1.,line+halo)*fade*margin*smoothstep(.35,1.,road));
  `);
  // The gate that passes lights the roof
  const beam = new THREE.PointLight(0xffffff, 0, 9, 1.6); scene.add(beam);
  // Real light on the lower body and wheels, in the render only.
  const padLights = [[-1.22,-1.35],[-1.22,.2],[-1.22,1.65],[0,2.46],[1.22,.55]].map(([x,z]) => {
    const led = new THREE.PointLight(0x12ff94, 0, 1.8, 1.5);
    led.position.set(x, .06, z);
    return led;
  });
  const key = new THREE.DirectionalLight(0xffffff, 1); key.position.set(-6, 8, -4); scene.add(key);

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: big.texture }, empty: { value: null }, show: { value: 1 }, slip: { value: new THREE.Vector3() }, depth: { value: big.depthTexture }, wide: { value: 1 }, night: u.night },
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `varying vec2 v; uniform sampler2D t,empty; uniform sampler2D depth; uniform float show,wide,night; uniform vec3 slip; void main(){ gl_FragColor=vec4(texture2D(t,v).rgb,1.);
      // At speed the lights leave displaced copies: along the drift of the camera, and away from the vanishing point
      if(slip.z>0.) for(int i=1;i<=3;i++){
        // Only the car writes depth. Its lamps and reflections keep their shape
        float k=float(i);
        vec2 from=v-(slip.xy/wide*k+(v-vec2(.5,.56))*vec2(${W}.,${H}.)*.011*k)*slip.z/vec2(${W}.,${H}.);
        vec3 c=texture2D(t,from).rgb;
        float red=smoothstep(.12,.55,c.r-max(c.g,c.b)), bright=night*smoothstep(.35,.95,max(c.r,max(c.g,c.b)));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,c,max(red,bright)*slip.z*(.62-.14*k)*(min(texture2D(depth,v).r,texture2D(depth,from).r)<1.?.12:1.));
      }
      // The car appears from its roof down over the empty studio
      if(show<1.){ float edge=mix(1.,-.4,show); gl_FragColor.rgb=mix(texture2D(empty,v).rgb,gl_FragColor.rgb,smoothstep(edge,edge+.4,v.y)); }
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.*1.6; }` }));
  let bare = null;
  const post = new THREE.Scene().add(quad), flat = new THREE.Camera();

  // The car's own outline, to put its picture (not its origin) where a pose wants it
  const outline = [];
  for (const [kind, g] of geometries) if (kind === 'paint' || kind === 'rest') { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i += 90) outline.push(new THREE.Vector3().fromBufferAttribute(p, i)); }
  for (const [x, y, z] of WHEELS) for (const dy of [-0.35, 0.35]) outline.push(new THREE.Vector3(x * 0.92, y + dy, z));
  function aim(p, ox = p.ox, oy = p.oy, margin = 1) {
    const a = THREE.MathUtils.degToRad(p.az), e = THREE.MathUtils.degToRad(p.el);
    // `lens` is the logarithm of fov: between two poses it changes evenly, and the car keeps its size
    camera.fov = Math.exp(p.lens ?? Math.log(p.fov)); const away = p.h / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.near = Math.max(0.1, away - 30); camera.far = away + 220;
    camera.position.set(-Math.sin(a) * Math.cos(e) * away, p.ty + Math.sin(e) * away, -Math.cos(a) * Math.cos(e) * away);
    camera.lookAt(0, p.ty, 0);
    // The gimbal follows the car a moment late
    if (p.pan || p.tilt) { camera.rotateY(THREE.MathUtils.degToRad(p.pan)); camera.rotateX(THREE.MathUtils.degToRad(p.tilt)); }
    // Extend the frame around the parked car without moving the camera, even on a narrow panel.
    camera.setViewOffset(W, H, W / 2 - ox - (margin - 1) * W / 2, H / 2 - oy - (margin - 1) * HOME_Y, W * margin, H * margin);
    camera.updateMatrixWorld();
  }
  /** Where the camera has to stand for a pose: angles, height of the picture, and the shift that centres the car's picture. */
  function resolve(p) {
    aim(p, W / 2, H / 2);
    const lo = [9, 9], hi = [-9, -9], v = new THREE.Vector3();
    for (const o of outline) { v.copy(o).project(camera); lo[0] = Math.min(lo[0], v.x); hi[0] = Math.max(hi[0], v.x); lo[1] = Math.min(lo[1], v.y); hi[1] = Math.max(hi[1], v.y); }
    return { az: p.az, el: p.el, h: p.h, ty: p.ty, pan: 0, tilt: 0, lens: Math.log(p.fov), sun: p.sun ?? 0, ox: p.x - (lo[0] + hi[0]) / 2 * W / 2, oy: p.y + (lo[1] + hi[1]) / 2 * H / 2 };
  }
  const tint = (into, a, b, n, light) => into.set(a).lerp(new THREE.Color(b), n).multiplyScalar(light), lerp = THREE.MathUtils.lerp;
  /** cam: from resolve(). night, road, fast: 0..1. show: how much of the car has appeared, 0..1. turn: angle of the lights around the car.
   *  pitch: degrees the nose rises. */
  function draw(cam, { night = 0, light = 1, run = 1, lamp = 1, road = 0, fast = 0, move = 0, angle = 0, turn = 0, phase = -1, show = 1, open = 0, mid = 960, half = 460, slip = [0, 0, 0], pitch = 0 } = {}) {
    const D = LOOK.day, N = LOOK.night;
    const margin = open ? OVERSCAN : 1, gates = THREE.MathUtils.smoothstep(fast, 0.2, 0.75);
    aim(cam, cam.ox, cam.oy, margin);
    // How far the car stands from the place the framing meant for it
    u.aside.value = 0;
    if (cam.pan) { const place = () => new THREE.Vector3(0, cam.ty, 0).project(camera).x * W / 2, at = place(); aim({ ...cam, pan: 0 }, cam.ox, cam.oy, margin); u.aside.value = at - place(); aim(cam, cam.ox, cam.oy, margin); }
    us.accent.value = 1 - THREE.MathUtils.smoothstep(camera.fov, POSES.fast.fov, POSES.rear.fov);
    tint(u.zenith.value, D.zenith, N.zenith, night, light); tint(u.horizon.value, D.horizon, N.horizon, night, light); tint(u.floor.value, D.floor, N.floor, night, light);
    u.mirror.value = lerp(D.mirror, N.mirror, night); u.night.value = night; u.move.value = move; u.road.value = road; u.fast.value = fast; u.pixelSize.value = 2 * margin * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / (H * scale); u.rush.value = 0.28 + 0.72 * fast; u.front.value = THREE.MathUtils.smoothstep(Math.cos(THREE.MathUtils.degToRad(cam.az)), -0.35, 0.35); u.gates.value = gates; u.open.value = open; u.light.value = light; u.mid.value = mid; u.half_.value = half;
    scene.environment = envs[night > 0.5 ? 1 : 0];
    scene.environmentIntensity = lerp(D.env, N.env, night) * light * (0.3 + 0.7 * Math.abs(2 * night - 1));
    scene.environmentRotation.set(turn + cam.sun + fast * .60, 0, 0);
    mats.glass.clearcoat = 1 - fast * .82;
    mats.glass.roughness = .05 + fast * .16;
    key.intensity = lerp(D.key, N.key, night) * light; shadow.material.opacity = lerp(D.shadow, N.shadow, night);
    mats.park.emissiveIntensity = lamp * 2.6; mats.park.userData.run.value = run;
    const red = Math.max(lamp * 1.5, fast * (1 - night) * 1.2); mats.tail.emissiveIntensity = red; u.tail.value = red * light * 0.3;
    for (const m of wheels) m.rotation.x = angle;
    for (const b of bodies) b.rotation.x = THREE.MathUtils.degToRad(pitch);
    ground.material.uniforms.phase.value = phase;
    if (phase >= 0 || padLights[0].parent) {
      for (const led of padLights) {
        if (phase < 0) { led.removeFromParent(); continue; }
        if (!led.parent) scene.add(led);
        const wave = (.5 + .5 * Math.cos(2 * Math.PI * (led.position.z / 5 - phase))) ** 4;
        led.intensity = lerp(6, 1.45, night) * (.42 + .58 * wave);
      }
    }
    // Under a road that hides it the mirrored car would still cover the lines below
    mirror.visible = fast < 0.9;
    wind.visible = road > 0.45; gate.visible = road > 0.35 && gates > 0;
    let near = 99, which = 0;
    for (const [at, shape, , pace] of GATES) { const z = passing(at, pace, move); if (Math.abs(z) < Math.abs(near)) { near = z; which = shape; } }
    beam.position.set(0, 3, near); beam.color.set(which === 2 ? 0xff3a28 : 0xffffff); beam.intensity = road * gates * lerp(2, 4, night) * Math.max(0, 1 - Math.abs(near) / 9);
    quad.material.uniforms.show.value = show; quad.material.uniforms.slip.value.set(slip[0], -slip[1], slip[2]); quad.material.uniforms.wide.value = margin;
    if (show < 1) {
      bare ??= new THREE.WebGLRenderTarget(W * scale, H * scale, { type: THREE.HalfFloatType });
      quad.material.uniforms.empty.value = bare.texture;
      car.visible = mirror.visible = shadow.visible = false;
      renderer.setRenderTarget(bare); renderer.render(scene, camera);
      car.visible = mirror.visible = shadow.visible = true;
    }
    renderer.setRenderTarget(big); renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.render(post, flat);
  }
  /** Screen place of a point of the car, for the view drawn last. */
  const project = (at) => { const v = new THREE.Vector3(...at).project(camera); return [(v.x + 1) * W / 2, (1 - v.y) * H / 2]; };
  const context = renderer.getContext(), buffer = new Uint8Array(w * h * 4);
  /** The picture drawn last, bottom row first. */
  const pixels = () => { context.readPixels(0, 0, w, h, context.RGBA, context.UNSIGNED_BYTE, buffer); return buffer; };
  return { draw, resolve, project, pixels, size: `${w}x${h}` };
}
