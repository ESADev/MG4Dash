// The car's studio: one car, two lights (day and night), one camera pose per screen.
import * as THREE from 'three';
import { wheel as luxuryWheel } from './wheel.js';

export const W = 1920, H = 720;
/** az: 0 looks at the nose, 90 at the car's left side, 180 at the tail. x, y: where the middle of the car's picture falls. */
export const POSES = {
  front: { az: 0, el: 2.5, d: 6.6, x: 960, y: 370, ty: 0.62, fov: 22 },
  home: { az: 42, el: 7, d: 9.3, x: 960, y: 325, ty: 0.62, fov: 22 },
  climate: { az: 14, el: 24, d: 10.2, x: 540, y: 372, ty: 0.7, fov: 22 },
  energy: { az: 126, el: 11, d: 9.8, x: 680, y: 370, ty: 0.65, fov: 22 },
  vehicle: { az: 90, el: 4, d: 10.2, x: 725, y: 355, ty: 0.62, fov: 22 },
  settings: { az: 58, el: 9, d: 11, x: 560, y: 360, ty: 0.62, fov: 22 },
  drive: { az: 180, el: 6.5, d: 8.6, x: 960, y: 355, ty: 0.75, fov: 26 },
  fast: { az: 180, el: 3.6, d: 5.9, x: 960, y: 350, ty: 0.75, fov: 37 },
};
const WHEELS = [[-1, 0.351, -1.271], [1, 0.351, -1.271], [-1, 0.373, 1.459], [1, 0.373, 1.459]];
export const ANCHORS = { fl: [-0.95, 0.35, -1.27], rl: [-0.95, 0.37, 1.46], port: [-0.9, 0.94, 1.72], glass: [0, 1.2, -0.55], tyreL: [-0.8, 0, 2.1], tyreR: [0.8, 0, 2.1] };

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
  day: { zenith: 0xaebfca, horizon: 0xe6eaeb, floor: 0xccd2d4, key: 2.2, env: 0.8, shadow: 0.62, mirror: 0.8, lamp: 0 },
  night: { zenith: 0x10151a, horizon: 0x3a434a, floor: 0x20262a, key: 1.1, env: 1.9, shadow: 0.85, mirror: 0.72, lamp: 1 },
};

/** Soft boxes reflected by the paint: a long roof light, two side strips and a low rim. */
function studio(renderer, night) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(night ? 0x20262a : 0x8b9aa4);
  const box = (w, h, x, y, z, power, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0.5, 0); s.add(m);
  };
  if (night) {
    box(2.2, 14, 0, 9, 0, 9, 0xdcecff); box(14, 0.7, -10, 3.6, 0, 9, 0xcfe4ff); box(1, 6, 7, 4, 9, 4, 0xe6eefc); box(8, 0.5, 0, 2.4, -11, 6, 0xdcecff);
  } else {
    box(9, 16, 0, 10, 0, 3.4); box(18, 3.5, -12, 5, 0, 3.2, 0xfff6e8); box(16, 4, 0, 4, -13, 2.4); box(12, 5, 12, 5, 4, 2, 0xdfefff);
  }
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 32), new THREE.MeshBasicMaterial({ color: night ? 0x0b1115 : 0x9aa4a9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.4; s.add(floor);
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, 0.015).texture;
  g.dispose();
  return t;
}

function lightBars(renderer, night) {
  const s = new THREE.Scene(); s.background = new THREE.Color(night ? 0x141a1f : 0x8f9ca5);
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6, m = new THREE.Mesh(new THREE.PlaneGeometry(night ? 7 : 16, night ? 0.75 : 2.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(night ? (k % 2 ? 0xffe9d2 : 0xdceaff) : 0xffffff).multiplyScalar(night ? 11 : 2.4), side: THREE.DoubleSide }));
    m.position.set(0, Math.cos(a) * 9, Math.sin(a) * 9); m.lookAt(0, 0, 0); s.add(m);
  }
  for (const x of [-12, 12]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xcfe2ff).multiplyScalar(night ? 0.9 : 1.6), side: THREE.DoubleSide })); m.position.set(x, 1.5, 0); m.lookAt(0, 1, 0); s.add(m); }
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, 0.02).texture; g.dispose(); return t;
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

/** A dark plate with ESADEV in grey, slanted, between two sets of racing stripes. */
async function plate() {
  await document.fonts.load("italic 700 150px 'Chakra Petch'", 'ESADEV');
  const c = Object.assign(document.createElement('canvas'), { width: 1040, height: 224 }), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 224); g.addColorStop(0, '#202427'); g.addColorStop(1, '#141719'); x.fillStyle = g; x.fillRect(0, 0, 1040, 224);
  x.strokeStyle = '#3b4146'; x.lineWidth = 6; x.beginPath(); x.roundRect(9, 9, 1022, 206, 22); x.stroke();
  const stripe = (at, w, color) => { x.fillStyle = color; x.beginPath(); x.moveTo(at + 44, 40); x.lineTo(at + 44 + w, 40); x.lineTo(at + w, 184); x.lineTo(at, 184); x.fill(); };
  stripe(44, 26, '#7c2420'); stripe(88, 14, '#4a5157'); stripe(118, 7, '#4a5157');
  stripe(926, 26, '#7c2420'); stripe(898, 14, '#4a5157'); stripe(880, 7, '#4a5157');
  x.font = "italic 700 168px 'Chakra Petch'"; x.textAlign = 'center'; x.textBaseline = 'middle'; x.letterSpacing = '10px'; x.fillStyle = '#8e969b'; x.fillText('ESADEV', 524, 120);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.112), new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.2 }));
}

export async function createStage(canvas, { size = 1, soft = 2 } = {}) {
  const scale = size * soft, w = W * size, h = H * size;
  const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true });
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const big = new THREE.WebGLRenderTarget(W * scale, H * scale, { type: THREE.HalfFloatType, samples: 4 });
  const envs = [[studio(renderer, false), studio(renderer, true)], [lightBars(renderer, false), lightBars(renderer, true)]];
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
  mirror.scale.y = -1;
  scene.add(car, mirror);

  const val = (value) => ({ value });
  const u = { zenith: val(new THREE.Color()), horizon: val(new THREE.Color()), floor: val(new THREE.Color()), mirror: val(0.8), night: val(0), move: val(0), road: val(0), fast: val(0), light: val(1), tail: val(0), mid: val(960), half: val(460), time: val(0) };
  const pos = 'varying vec3 p; void main(){ p=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }';
  const shared = `varying vec3 p; uniform vec3 zenith,horizon,tarmac; uniform float mirror,night,move,road,fast,light,tail,mid,half_,time;
    float h1(vec2 q){ return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453); }
    float noise(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
    // The same, repeating after n cells, so that the road closes on itself
    float lap(vec2 q,float n){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); float a=mod(i.y,n),b=mod(i.y+1.,n); return mix(mix(h1(vec2(i.x,a)),h1(vec2(i.x+1.,a)),f.x),mix(h1(vec2(i.x,b)),h1(vec2(i.x+1.,b)),f.x),f.y); }
    // The middle belongs to the scene. Behind the columns of text and the row of keys it is calm
    float veil(){ vec2 f=gl_FragCoord.xy/${scale.toFixed(1)}; return (1.-.96*smoothstep(half_*.72,half_*1.02,abs(f.x-mid)))*mix(.12,1.,smoothstep(105.,215.,f.y)); }`;
  const us = { ...u, half_: u.half, tarmac: u.floor };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: us, vertexShader: pos,
    fragmentShader: shared + `void main(){ vec3 d=normalize(p); float h=d.y; vec3 c=mix(horizon,zenith,smoothstep(0.,.34,h));
      float a=atan(d.x,-d.z);
      // Two ranges of hills on the way ahead, and the light behind them
      float ahead=exp(-a*a*2.2);
      vec3 dawn=mix(vec3(1.,.93,.82),vec3(.60,.40,.36),night);
      c+=road*light*dawn*ahead*exp(-max(h,0.)*mix(16.,9.,fast))*mix(mix(.16,.10,night),mix(.42,.30,night),fast);
      c*=1.-.30*fast*(1.-night)*(1.-ahead*.9);
      c=mix(c,vec3(1.,.74,.48),.75*fast*(1.-night)*ahead*exp(-max(h,0.)*7.));
      float r1=.030+.050*noise(vec2(a*5.+3.,1.))+.012*noise(vec2(a*23.,4.)), r2=.012+.034*noise(vec2(a*9.+9.,7.))+.007*noise(vec2(a*41.,2.));
      vec3 far=mix(horizon,zenith*mix(.82,.75,night),.45), near=mix(horizon,mix(vec3(.30,.38,.42),vec3(.006,.010,.013),night)*light,.62);
      c=mix(c,far,road*(1.-smoothstep(r1-.0015,r1+.0015,h))*step(0.,h)); c=mix(c,near,road*(1.-smoothstep(r2-.0012,r2+.0012,h))*step(-.002,h));
      // Behind the text: one even tone instead of hills and glow
      c=mix(c,mix(horizon,zenith,smoothstep(0.,.34,h)),road*(1.-veil())*.82);
      gl_FragColor=vec4(c,1.); }` }));
  sky.renderOrder = -2;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(178, 128), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: us, vertexShader: pos,
    fragmentShader: shared + `void main(){ float r=length(p.xz), x=abs(p.x), z=p.z-move; vec3 c=mix(tarmac,horizon,smoothstep(3.,mix(34.,120.,road),r));
      float haze=1.-smoothstep(20.,120.,r), v=veil();
      if(road>.001){
        vec3 tar=mix(tarmac*.80,tarmac*.62,night), land=mix(tarmac*1.02,tarmac*.42,night);
        float grain=mix(lap(vec2(p.x*9.,z),144.)*.6+lap(vec2(p.x*23.,z*2.25),324.)*.4,lap(vec2(p.x*9.,z*.125),18.)*.6+lap(vec2(p.x*23.,z/6.),24.)*.4,fast);
        vec3 way=mix(land,tar,1.-smoothstep(5.75,5.95,x)); way*=1.+(grain-.5)*mix(.10,.34,fast)*haze*v;
        // Lane marks: the shutter smears them as the car gets faster
        float soft=mix(.04,.34,fast), k=fract(z/12.), dash=smoothstep(0.,soft,k)*(1.-smoothstep(.36,.36+soft,k));
        float px=fwidth(p.x)*1.2, mark=(1.-smoothstep(.065,.065+px,abs(x-1.85)))*dash+(1.-smoothstep(.07,.07+px,abs(x-5.45)));
        way=mix(way,mix(vec3(1.),vec3(.62,.70,.75),night)*light,min(mark,1.)*haze*mix(.85,.62,night)*mix(.22,1.,v));
        // Pools of the street lamps every 24 m; they run into one another at speed
        float zone=(fract(z/24.)-.5)*24., pool=exp(-(zone*zone/mix(20.,120.,fast)+(x-4.6)*(x-4.6)/9.));
        way+=night*light*vec3(1.,.74,.48)*pool*haze*mix(.15,.03,fast)*v;
        // The tail lights on the wet road behind
        float back=smoothstep(1.9,3.4,p.z)*exp(-max(p.z-2.1,0.)*mix(.95,.40,fast)), lampx=exp(-pow(abs(x-.62)/mix(.34,.22,fast),2.));
        way+=vec3(1.,.05,.03)*tail*mix(.12,.5,night)*back*(lampx*.55+.12*exp(-x*x))*(.8+.4*lap(vec2(p.x*14.,z*.5),72.));
        way=mix(way,tar,(1.-v)*.8);
        c=mix(c,mix(way,horizon,smoothstep(30.,130.,r)),road);
      }
      gl_FragColor=vec4(c,mix(mirror,1.,smoothstep(2.2,6.,r))); }` }));
  ground.rotation.x = -Math.PI / 2;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 5.9), new THREE.MeshBasicMaterial({ map: glow([[0, 'rgba(0,0,0,1)'], [0.5, 'rgba(0,0,0,.86)'], [0.75, 'rgba(0,0,0,.3)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.004; shadow.renderOrder = 1;
  scene.add(sky, ground, shadow);

  // ── The road's furniture. Everything comes out of the distance and dissolves before it reaches the text.
  const moving = (geometry, count, seed, vertex, fragment, additive) => {
    const m = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: us, blending: additive ? THREE.CustomBlending : THREE.NormalBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 seed; varying vec3 p; varying vec4 s; varying vec3 l; uniform float move,fast,time,night; void main(){ s=seed; l=position; vec3 q=position; ${vertex} p=q; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: shared.replace('varying vec3 p;', 'varying vec3 p; varying vec4 s; varying vec3 l;') + `void main(){ ${fragment} }` }), count);
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(count * 4).map((_, i) => seed(Math.floor(i / 4), i % 4)), 4));
    m.frustumCulled = false; m.renderOrder = 2; scene.add(m); return m;
  };
  const rnd = (n) => { const x = Math.sin(n * 78.233 + 4.1) * 43758.5453; return x - Math.floor(x); };
  // Street lamps (night) and marker posts (day), 24 m apart
  const posts = moving(new THREE.BoxGeometry(1, 1, 1), 24, (i, c) => [i % 2 ? 1 : -1, Math.floor(i / 2), i % 2, 0][c],
    'float side=seed.x, z=mod(seed.y*24.+12.+move,288.)-282.; q=vec3(side*7.4,0.,z)+vec3(position.x*.09,(position.y+.5)*5.4,position.z*.09);',
    'float d=-p.z, a=smoothstep(26.,44.,d)*(1.-smoothstep(130.,230.,d))*road*(1.-fast*.85)*veil(); vec3 c=mix(vec3(.36,.42,.45),vec3(.05,.06,.07),night); gl_FragColor=vec4(c*light,a);');
  const heads = moving(new THREE.PlaneGeometry(1, 1), 24, (i, c) => [i % 2 ? 1 : -1, Math.floor(i / 2), 0, 0][c],
    'float z=mod(seed.y*24.+12.+move,288.)-282.; q=vec3(seed.x*5.9,5.4,z)+vec3(position.x*2.6,position.y*1.5,0.);',
    'float d=-p.z, a=smoothstep(20.,38.,d)*(1.-smoothstep(150.,250.,d))*road*night*light*veil(); vec2 e=l.xy*2.; float g=exp(-dot(e*vec2(1.,1.6),e)*5.)*.8+exp(-(e.x*e.x*6.+e.y*e.y*260.))*1.6; gl_FragColor=vec4(vec3(1.,.80,.56)*g*a*mix(1.,.6,fast),0.);', true);
  // Fast only: threads of light, and arches the car flies through
  const threads = moving(new THREE.BoxGeometry(1, 1, 1), 190, (i, c) => rnd(i * 4 + c),
    'float a=seed.x*6.2832, rad=2.7+seed.y*seed.y*9.; float sp=170./288.*(2.+floor(seed.w*3.999)), len=mix(2.,9.+seed.z*13.,fast); float z=mod(seed.z*170.+move*sp,170.)-150.; q=vec3(cos(a)*rad*1.25,.06+abs(sin(a))*rad*.62,z)+vec3(position.xy*(.010+.014*seed.w)*mix(1.5,1.,night),position.z*len);',
    'float d=9.-p.z, a=smoothstep(0.,9.,d)*(1.-smoothstep(70.,150.,d))*fast*road*veil(); a*=smoothstep(-.5,.5,l.z)*.9+.1; vec3 c=s.w>.80?vec3(1.,.20,.12):(s.w>.62?vec3(1.,.72,.42):vec3(.72,.88,1.)); vec3 day=s.w>.80?vec3(.80,.16,.10):(s.w>.45?vec3(.05,.11,.16):vec3(1.)); gl_FragColor=mix(vec4(day*a*.8,a*.8),vec4(c*a*1.5,0.),night);', true);
  const arches = moving(new THREE.TorusGeometry(1, 0.0045, 6, 96, Math.PI), 6, (i, c) => [i, i % 2, 0, 0][c],
    'float z=mod(seed.x*34.+move*340./288.,204.)-198.; q=vec3(position.x*7.6,position.y*4.9,z+position.z*7.);',
    'float d=-p.z, a=smoothstep(12.,40.,d)*(1.-smoothstep(90.,190.,d))*fast*road*light*veil(); vec3 c=s.y>.5?vec3(1.,.24,.14):vec3(.70,.87,1.); vec3 day=s.y>.5?vec3(.82,.20,.13):vec3(1.); gl_FragColor=mix(vec4(day*a,a),vec4(c*a*1.7,0.),night);', true);
  const furniture = [posts, heads, threads, arches];
  const key = new THREE.DirectionalLight(0xfff4e4, 1); key.position.set(-6, 8, -4); scene.add(key);

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: big.texture }, fade: { value: 1 } },
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `varying vec2 v; uniform sampler2D t; uniform float fade; void main(){ gl_FragColor=vec4(texture2D(t,v).rgb*fade,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.*1.6; }` }));
  const post = new THREE.Scene().add(quad), flat = new THREE.Camera();

  // The car's own outline, to put its picture (not its origin) where a pose wants it
  const outline = [];
  for (const [kind, g] of geometries) if (kind === 'paint' || kind === 'rest') { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i += 90) outline.push(new THREE.Vector3().fromBufferAttribute(p, i)); }
  for (const [x, y, z] of WHEELS) for (const dy of [-0.35, 0.35]) outline.push(new THREE.Vector3(x * 0.92, y + dy, z));
  function aim(p, ox = p.ox, oy = p.oy) {
    const a = THREE.MathUtils.degToRad(p.az), e = THREE.MathUtils.degToRad(p.el);
    camera.fov = p.fov;
    camera.position.set(-Math.sin(a) * Math.cos(e) * p.d, p.ty + Math.sin(e) * p.d, -Math.cos(a) * Math.cos(e) * p.d);
    camera.lookAt(0, p.ty, 0);
    camera.setViewOffset(W, H, W / 2 - ox, H / 2 - oy, W, H);
    camera.updateMatrixWorld();
  }
  /** Where the camera has to stand for a pose: angles, distance, and the shift that centres the car's picture. */
  function resolve(p) {
    aim(p, W / 2, H / 2);
    const lo = [9, 9], hi = [-9, -9], v = new THREE.Vector3();
    for (const o of outline) { v.copy(o).project(camera); lo[0] = Math.min(lo[0], v.x); hi[0] = Math.max(hi[0], v.x); lo[1] = Math.min(lo[1], v.y); hi[1] = Math.max(hi[1], v.y); }
    return { az: p.az, el: p.el, d: p.d, ty: p.ty, fov: p.fov, ox: p.x - (lo[0] + hi[0]) / 2 * W / 2, oy: p.y + (lo[1] + hi[1]) / 2 * H / 2 };
  }
  const tint = (into, a, b, n, light) => into.set(a).lerp(new THREE.Color(b), n).multiplyScalar(light), lerp = THREE.MathUtils.lerp;
  /** cam: from resolve(). night, road, fast: 0..1. turn: angle of the lights around the car. */
  function draw(cam, { night = 0, light = 1, run = 1, lamp = 1, road = 0, fast = 0, move = 0, angle = 0, turn = 0, bob = 0, pitch = 0, mid = 960, half = 460 } = {}) {
    const D = LOOK.day, N = LOOK.night;
    aim(cam);
    tint(u.zenith.value, D.zenith, N.zenith, night, light); tint(u.horizon.value, D.horizon, N.horizon, night, light); tint(u.floor.value, D.floor, N.floor, night, light);
    u.mirror.value = lerp(D.mirror, N.mirror, night); u.night.value = night; u.move.value = move; u.road.value = road; u.fast.value = fast; u.light.value = light; u.mid.value = mid; u.half.value = half;
    // The lights change over while they are low
    const drive = road > 0.5 ? 1 : 0, dip = (0.3 + 0.7 * Math.abs(2 * night - 1)) * (0.5 + 0.5 * Math.abs(2 * road - 1));
    scene.environment = envs[drive][night > 0.5 ? 1 : 0];
    scene.environmentIntensity = lerp(D.env, N.env, night) * light * dip * (drive ? lerp(1, lerp(0.62, 0.42, fast), night) : 1);
    scene.environmentRotation.set(drive ? move / 24 * Math.PI / 6 * 2 : turn, 0, 0);
    key.intensity = lerp(D.key, N.key, night) * light; shadow.material.opacity = lerp(D.shadow, N.shadow, night);
    mats.park.emissiveIntensity = lamp * 2.6; mats.park.userData.run.value = run;
    const red = lamp * 1.5; mats.tail.emissiveIntensity = red; u.tail.value = red * light * 0.3;
    for (const [o, s] of [[car, 1], [mirror, -1]]) { o.position.y = bob * s; o.rotation.x = pitch * s; }
    for (const m of wheels) m.rotation.x = angle;
    for (const m of furniture) m.visible = road > 0.001;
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
