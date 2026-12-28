// The car's studio: one car, two lights (day and night), one camera pose per screen.
import * as THREE from 'three';
import { wheel as luxuryWheel } from './wheel.js';
import { BESIDE, DRIVE_Y, LAP } from './clips.js';

export const W = 1920, H = 720;
/** az: 0 looks at the nose, 90 at the car's left side, 180 at the tail. h: metres from the top to the bottom of the screen at the car.
 *  fov: the lens. Driving looks from behind, a little over the roof, through a wide one: the road runs to one point. x, y: where the middle of the car's picture falls.
 *  sun: turns the lights, so that the long roof light does not mirror itself in the roof seen from above. */
const DRIVE_POSE = { az: 180, el: 9, h: 5.7, x: 960, y: DRIVE_Y, ty: 0.75, fov: 34 };
export const POSES = {
  front: { az: 0, el: 2.5, h: 2.57, x: 960, y: 370, ty: 0.62, fov: 22 },
  home: { az: 42, el: 7, h: 3.62, x: 960, y: 325, ty: 0.62, fov: 22 },
  climate: { az: 14, el: 24, h: 3.97, x: 540, y: 372, ty: 0.7, fov: 22 },
  energy: { az: 126, el: 11, h: 3.81, x: 680, y: 370, ty: 0.65, fov: 22 },
  vehicle: { az: 180, el: 82, h: 5.4, x: 705, y: 325, ty: 0.62, fov: 22, sun: 0.9 },
  settings: { az: 58, el: 9, h: 4.28, x: 560, y: 360, ty: 0.62, fov: 22 },
  drive: DRIVE_POSE,
  fast: DRIVE_POSE,
  beside: { ...DRIVE_POSE, h: DRIVE_POSE.h * BESIDE.zoom, y: BESIDE.y },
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
  day: { zenith: 0x9dbbd4, horizon: 0xf7fafc, floor: 0xd3dce3, key: 2.6, env: 1.15, shadow: 0.8, mirror: 0.66, lamp: 0 },
  night: { zenith: 0x10151a, horizon: 0x3a434a, floor: 0x20262a, key: 1.1, env: 1.9, shadow: 0.85, mirror: 0.72, lamp: 1 },
};

/** Soft boxes reflected by the paint: a long roof light, two side strips and a low rim. */
function studio(renderer, night) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(night ? 0x20262a : 0x4d5d6b);
  const box = (w, h, x, y, z, power, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0.5, 0); s.add(m);
  };
  if (night) {
    box(2.2, 14, 0, 9, 0, 9, 0xdcecff); box(14, 0.7, -10, 3.6, 0, 9, 0xcfe4ff); box(1, 6, 7, 4, 9, 4, 0xe6eefc); box(8, 0.5, 0, 2.4, -11, 6, 0xdcecff);
  } else {
    box(5, 16, 0, 10, 0, 5); box(18, 1.8, -12, 4.6, 0, 6, 0xfff3e0); box(16, 2, 0, 3.6, -13, 4, 0xf2f8ff); box(12, 3, 12, 5, 4, 3.4, 0xd6e9ff);
  }
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 32), new THREE.MeshBasicMaterial({ color: night ? 0x0b1115 : 0x9aa4a9 }));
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

/** A 16 × 72 m strip of matte ground. Mipmaps soften the distant flecks. */
function groundDetail() {
  const w = 512, h = 2304, canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = canvas.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  let seed = 0;
  const random = () => rnd(++seed);
  // Wrap the strokes too, so neither edge of the strip forms a seam.
  function stroke(x, y, width, length, alpha) {
    g.globalAlpha = alpha;
    g.fillStyle = random() < .5 ? '#000' : '#fff';
    x = (x + w) % w; y = (y + h) % h;
    for (let u = x; u + width > 0; u -= w) {
      for (let v = y; v + length > 0; v -= h) g.fillRect(u, v, width, length);
    }
  }
  for (let i = 0; i < 17000; i++) {
    const coarse = i < 1800;
    stroke(random() * w, random() * h, coarse ? 4 + random() * 15 : 1 + random() * 3,
      coarse ? 12 + random() * 40 : 3 + random() * 14, coarse ? .075 : .19);
  }
  for (let i = 0; i < 900; i++) {
    const x = random() * w, y = random() * h;
    stroke(x, y, 1.5 + random() * 3, 6 + random() * 22, .52 + random() * .43);
    if (random() < .35) stroke(x + 5, y + random() * 15, 1.4, 4 + random() * 7, .55);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

export async function createStage(canvas, { size = 1, soft = 2 } = {}) {
  const scale = size * soft, w = W * size, h = H * size;
  const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true });
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const big = new THREE.WebGLRenderTarget(W * scale, H * scale, { type: THREE.HalfFloatType, samples: 4 });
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
  mirror.scale.y = -1;
  scene.add(car, mirror);

  const val = (value) => ({ value });
  const u = { zenith: val(new THREE.Color()), horizon: val(new THREE.Color()), floor: val(new THREE.Color()), mirror: val(0.8), night: val(0), move: val(0), road: val(0), fast: val(0), gates: val(1), open: val(0), light: val(1), tail: val(0), mid: val(960), half_: val(460) };
  const pos = 'varying vec3 p; void main(){ p=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }';
  const shared = `varying vec3 p; uniform vec3 zenith,horizon,floorColor; uniform float mirror,night,move,road,fast,gates,open,light,tail,mid,half_;
    vec2 pixel(){ return gl_FragCoord.xy/${scale.toFixed(1)}; }
    // Respect the margins used for the controls. The open view has none: the panel cuts it wherever it ends.
    float veil(){ vec2 f=pixel(); return open>0.?1.:(1.-smoothstep(half_*.72,half_*1.02,abs(f.x-mid)))*mix(.12,1.,smoothstep(105.,215.,f.y)); }
    vec3 windBackdrop(){
      vec2 v=(pixel()-vec2(960.,mix(385.,455.,open)))/mix(vec2(760.,430.),vec2(640.,360.),open);
      float body=exp(-dot(v,v)*1.3);
      vec3 edge=mix(vec3(.86,.94,1.03),vec3(.018,.021,.026),night);
      vec3 centre=mix(vec3(1.75,1.82,1.88),vec3(.067,.071,.082),night);
      // A soft bloom around the silhouette.
      vec2 plume=v*vec2(1.9,1.5);
      vec3 glow=mix(vec3(.12,.07,.055),vec3(.055,.007,.005),night);
      return (mix(edge,centre,body)+fast*glow*exp(-dot(plume,plume)))*light;
    }`;
  const us = { ...u, floorColor: u.floor };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: us, vertexShader: pos,
    fragmentShader: shared + `void main(){
      vec3 studio=mix(horizon,zenith,smoothstep(0.,.34,normalize(p).y));
      gl_FragColor=vec4(mix(studio,windBackdrop(),road),1.);
    }` }));
  sky.renderOrder = -2;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(178, 128), new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    uniforms: { ...us, detail: val(groundDetail()), phase: val(-1) }, vertexShader: pos,
    fragmentShader: shared + `uniform sampler2D detail; uniform float phase;
    void main(){
      float r=length(p.xz);
      vec3 studio=mix(floorColor,horizon,smoothstep(3.,34.,r));
      float contact=exp(-dot(p.xz*vec2(.56,.26),p.xz*vec2(.56,.26)));
      float tailLight=smoothstep(1.9,3.,p.z)*exp(-max(p.z-2.1,0.)*.85);
      float lampX=(abs(p.x)-.63)/.38;
      tailLight*=exp(-lampX*lampX);
      vec3 color=studio;
      float opacity=mix(mirror,1.,smoothstep(2.2,6.,r));
      if(road>0.){
        // Translate in world metres. The perspective and foreshortening come from the ground plane.
        vec2 uv=vec2(p.x/16.,(p.z-move)/72.);
        vec2 blur=vec2(0.,mix(.10,.28,fast)/72.);
        float marks=(texture2D(detail,uv-blur).r+2.*texture2D(detail,uv).r+texture2D(detail,uv+blur).r)*.25-.502;
        float proximity=1.-smoothstep(3.,18.,r);
        // Leave a little texture visible immediately behind the tyres.
        float trail=1.-smoothstep(160.,340.,abs(pixel().x-mid));
        float mask=max(veil(),trail*.86)*(1.-smoothstep(8.,34.,r));
        vec3 matte=windBackdrop()*(1.-proximity*mix(.26,.33,night));
        // Favour lighter flecks on the night surface and darker ones in daylight.
        float contrast=mix(1.08,1.8,night);
        matte*=1.+(marks*contrast+abs(marks)*mix(-.16,.64,night))*mask*mix(1.,.78,fast);
        // Keep the lighter chips readable in the dark even on a compressed draft.
        matte+=vec3(.34,.36,.39)*max(marks-.05,0.)*night*mask*mix(1.,.55,fast);
        matte*=1.-.48*contact;
        matte+=vec3(1.,.04,.025)*tail*tailLight*.125;
        color=mix(studio,matte,road);
        opacity=mix(opacity,1.,road);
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
      vertexShader: `attribute vec4 seed; varying vec3 p; varying vec4 s; varying vec3 l; uniform float move,fast,night,open; void main(){
        s=seed; l=position; vec3 q; ${vertex}
        p=q; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
      }`,
      fragmentShader: shared.replace('varying vec3 p;', 'varying vec3 p; varying vec4 s; varying vec3 l;') + `void main(){ ${fragment} }` }), count);
    const seeds = Float32Array.from({ length: count * 4 }, (_, i) => seed(Math.floor(i / 4), i % 4));
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    m.frustumCulled = false; m.renderOrder = 2; scene.add(m); return m;
  };
  // Straight, tapered speed lines. Each pair shares a direction and travels
  // past the camera once or twice per lap.
  const LINES = 110;
  const wind = moving(new THREE.PlaneGeometry(1, 1), 2 * LINES, (i, c) => {
    const pair = Math.floor(i / 2), k = pair * 4;
    const angle = (pair % 12 + rnd(k) * .88) / 12;
    const phase = (Math.floor(pair / 12) + rnd(k + 2)) / 11;
    return [angle + (i % 2) * .003, rnd(k + 1), phase, rnd(k + 3)][c];
  }, `
    float a=seed.x*6.283185;
    float speed=mix(1.,2.,step(.60,seed.y));
    float accent=mod(float(gl_InstanceID),2.);
    float span=mix(3.6+seed.w*5.5,7.+seed.w*9.,fast)*mix(1.,.58,accent);
    float z=mod(seed.z*72.+move*speed,72.)-60.+position.y*span;
    // Low beside the car, on both sides, so that none crosses its body
    float side=sign(cos(a)), out_=1.7+seed.y*mix(8.,14.,open);
    float width=mix(.024,.062,seed.w*seed.w)*mix(1.,.4,accent)*mix(1.,1.22,fast)*mix(1.,1.4,open);
    q=vec3(side*out_+position.x*width,.05+.5*abs(sin(a))*min(1.,out_-1.4),z);
  `, `
    float mask=smoothstep(-52.,-20.,p.z)*(1.-smoothstep(2.,8.,p.z))*veil();
    float t=l.y+.5;
    float tip=smoothstep(0.,.84,t)*(1.-smoothstep(.84,1.,t));
    float aa=max(.065,fwidth(l.x)*.5);
    float stroke=(1.-smoothstep(-aa,aa,abs(l.x)-.44*tip))*min(1.,.64/aa);
    vec3 pearl=mix(vec3(1.55),vec3(.66,.73,.82),night);
    vec3 ink=mix(vec3(.03,.05,.075),vec3(.30,.35,.42),night);
    float tone=fract(s.y*7.+s.w*3.);
    vec3 tint=mix(ink,pearl,step(.42,tone));
    tint=mix(tint,vec3(.98,.046,.023),step(.85,tone)*mix(.64,.98,fast));
    float opacity=mask*stroke*sqrt(tip)*smoothstep(.45,1.,road)*mix(.34,.9,fast);
    gl_FragColor=vec4(tint*light,opacity);
  `);
  // Gates of light the car drives through: a circle, a square and a triangle in turn, one every third of a lap.
  // At speed each one draws a short trail. Below the ground the same outline shows as its reflection.
  const TRAIL = 6;
  const gate = moving(new THREE.PlaneGeometry(1, 1), 3 * TRAIL, (i, c) => [i % 3, Math.floor(i / 3) / (TRAIL - 1), 0, 0][c], `
    float z=mod(seed.x*24.+move,72.)-58.-seed.y*2.6*fast;
    q=vec3(position.x*8.,1.05+position.y*8.,z);
  `, `
    vec2 g=vec2(p.x,abs(p.y)-1.05);
    float d;
    if(s.x<.5) d=length(g)-2.05;
    else if(s.x<1.5){ vec2 k=abs(g)-vec2(1.95-.55); d=length(max(k,0.))+min(max(k.x,k.y),0.)-.55; }
    else { // Equal sides, rounded
      vec2 k=vec2(abs(g.x),g.y+.32); const float n=1.7320508; float half_side=2.05;
      k.x-=half_side; k.y+=half_side/n;
      if(k.x+n*k.y>0.) k=vec2(k.x-n*k.y,-n*k.x-k.y)/2.;
      k.x-=clamp(k.x,-2.*half_side,0.); d=-length(k)*sign(k.y)-.5; }
    d=abs(d);
    float px=max(fwidth(d),.0001), wide=.035;
    float line=(1.-smoothstep(wide,wide+px*1.2,d))*min(1.,wide*2.4/px+.35);
    float halo=exp(-d*mix(9.,5.5,night))*mix(.16,.3,night);
    float far=smoothstep(-56.,-26.,p.z), near=1.-smoothstep(2.5,7.5,p.z);
    float below=p.y<0.?mix(.22,.3,night)*exp(p.y*.9):1.;
    float ghost=s.y>0.?(1.-s.y)*.42*fast:1.;
    vec3 ink=s.x>1.5?mix(vec3(.92,.05,.03),vec3(1.5,.10,.06),night):mix(vec3(.10,.22,.36),vec3(.95,1.15,1.35),night);
    gl_FragColor=vec4(ink*light,min(1.,(line*mix(.8,.95,night)+halo))*far*near*below*ghost*gates*smoothstep(.35,1.,road)*max(veil(),.0));
  `);
  // The gate that passes lights the roof
  const beam = new THREE.PointLight(0xe4f0ff, 0, 9, 1.6); scene.add(beam);
  // Real light on the lower body and wheels, in the render only.
  const padLights = [[-1.22,-1.35],[-1.22,.2],[-1.22,1.65],[0,2.46],[1.22,.55]].map(([x,z]) => {
    const led = new THREE.PointLight(0x12ff94, 0, 1.8, 1.5);
    led.position.set(x, .06, z);
    return led;
  });
  const key = new THREE.DirectionalLight(0xfff4e4, 1); key.position.set(-6, 8, -4); scene.add(key);

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: big.texture }, empty: { value: null }, show: { value: 1 } },
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `varying vec2 v; uniform sampler2D t,empty; uniform float show; void main(){ gl_FragColor=vec4(texture2D(t,v).rgb,1.);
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
  function aim(p, ox = p.ox, oy = p.oy) {
    const a = THREE.MathUtils.degToRad(p.az), e = THREE.MathUtils.degToRad(p.el);
    // `lens` is the logarithm of fov: between two poses it changes evenly, and the car keeps its size
    camera.fov = Math.exp(p.lens ?? Math.log(p.fov)); const away = p.h / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.near = Math.max(0.1, away - 30); camera.far = away + 220;
    camera.position.set(-Math.sin(a) * Math.cos(e) * away, p.ty + Math.sin(e) * away, -Math.cos(a) * Math.cos(e) * away);
    camera.lookAt(0, p.ty, 0);
    camera.setViewOffset(W, H, W / 2 - ox, H / 2 - oy, W, H);
    camera.updateMatrixWorld();
  }
  /** Where the camera has to stand for a pose: angles, height of the picture, and the shift that centres the car's picture. */
  function resolve(p) {
    aim(p, W / 2, H / 2);
    const lo = [9, 9], hi = [-9, -9], v = new THREE.Vector3();
    for (const o of outline) { v.copy(o).project(camera); lo[0] = Math.min(lo[0], v.x); hi[0] = Math.max(hi[0], v.x); lo[1] = Math.min(lo[1], v.y); hi[1] = Math.max(hi[1], v.y); }
    return { az: p.az, el: p.el, h: p.h, ty: p.ty, lens: Math.log(p.fov), sun: p.sun ?? 0, ox: p.x - (lo[0] + hi[0]) / 2 * W / 2, oy: p.y + (lo[1] + hi[1]) / 2 * H / 2 };
  }
  const tint = (into, a, b, n, light) => into.set(a).lerp(new THREE.Color(b), n).multiplyScalar(light), lerp = THREE.MathUtils.lerp;
  /** cam: from resolve(). night, road, fast: 0..1. show: how much of the car has appeared, 0..1. turn: angle of the lights around the car. */
  function draw(cam, { night = 0, light = 1, run = 1, lamp = 1, road = 0, fast = 0, move = 0, angle = 0, turn = 0, phase = -1, show = 1, open = 0, gates = 1, mid = 960, half = 460 } = {}) {
    const D = LOOK.day, N = LOOK.night;
    aim(cam);
    tint(u.zenith.value, D.zenith, N.zenith, night, light); tint(u.horizon.value, D.horizon, N.horizon, night, light); tint(u.floor.value, D.floor, N.floor, night, light);
    u.mirror.value = lerp(D.mirror, N.mirror, night); u.night.value = night; u.move.value = move; u.road.value = road; u.fast.value = fast; u.gates.value = gates; u.open.value = open; u.light.value = light; u.mid.value = mid; u.half_.value = half;
    scene.environment = envs[night > 0.5 ? 1 : 0];
    scene.environmentIntensity = lerp(D.env, N.env, night) * light * (0.3 + 0.7 * Math.abs(2 * night - 1));
    scene.environmentRotation.set(turn + cam.sun + road * .60, 0, 0);
    mats.glass.clearcoat = 1 - road * .82;
    mats.glass.roughness = .05 + road * .16;
    key.intensity = lerp(D.key, N.key, night) * light; shadow.material.opacity = lerp(D.shadow, N.shadow, night);
    mats.park.emissiveIntensity = lamp * 2.6; mats.park.userData.run.value = run;
    const red = Math.max(lamp * 1.5, road * (1 - night) * 1.2); mats.tail.emissiveIntensity = red; u.tail.value = red * light * 0.3;
    for (const m of wheels) m.rotation.x = angle;
    ground.material.uniforms.phase.value = phase;
    if (phase >= 0 || padLights[0].parent) {
      for (const led of padLights) {
        if (phase < 0) { led.removeFromParent(); continue; }
        if (!led.parent) scene.add(led);
        const wave = (.5 + .5 * Math.cos(2 * Math.PI * (led.position.z / 5 - phase))) ** 4;
        led.intensity = lerp(6, 1.45, night) * (.42 + .58 * wave);
      }
    }
    wind.visible = road > 0.45; gate.visible = road > 0.35 && gates > 0;
    let near = 99, which = 0;
    for (let k = 0; k < 3; k++) { const z = (((k * LAP / 3 + move) % LAP) + LAP) % LAP - 58; if (Math.abs(z) < Math.abs(near)) { near = z; which = k; } }
    beam.position.set(0, 3, near); beam.color.set(which === 2 ? 0xff4a34 : 0xe4f0ff); beam.intensity = road * gates * lerp(8, 14, night) * Math.max(0, 1 - Math.abs(near) / 9);
    quad.material.uniforms.show.value = show;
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
