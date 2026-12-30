// The 18 inch wheel of the MG4 Luxury (2023), drawn from photographs: five pentagon frames in machined
// silver over a black aero disc. Units: the rim's radius is 1, the outer face looks at +z.
import * as THREE from 'three';

const turn = (pts, a) => pts.map(([x, y]) => new THREE.Vector2(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)));
const ring = (r0, r1) => { const s = new THREE.Shape().absarc(0, 0, r1, 0, 7, false); s.holes.push(new THREE.Path().absarc(0, 0, r0, 0, 7, true)); return s; };

export function wheel() {
  const silver = new THREE.MeshPhysicalMaterial({ color: 0xb4b8bb, metalness: 0.85, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x0b0c0e, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 });
  const hole = new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 1 });
  const g = new THREE.Group();
  const add = (geo, mat, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.z = z; g.add(m); return m; };
  const solid = (shape, depth, bevel) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 72 });

  // Black disc, dished towards the tyre, with a dark opening inside every frame
  add(new THREE.LatheGeometry([[0, 0.02], [0.2, 0.02], [0.45, -0.01], [0.75, -0.07], [0.93, -0.12], [0.99, -0.12]].map((p) => new THREE.Vector2(...p)), 120).rotateX(Math.PI / 2), black).material.side = THREE.DoubleSide;
  for (let k = 0; k < 5; k++) {
    const a = k * Math.PI * 2 / 5;
    const frame = new THREE.Shape(turn([[-0.045, 0.1], [-0.075, 0.2], [-0.235, 0.46], [-0.225, 0.925], [0.225, 0.925], [0.235, 0.46], [0.075, 0.2], [0.045, 0.1]].reverse(), a));
    frame.holes.push(new THREE.Path(turn([[0, 0.2], [-0.15, 0.49], [-0.148, 0.85], [0.148, 0.85], [0.15, 0.49]], a)));
    add(solid(frame, 0.05, 0.014), silver, 0.0);
    add(new THREE.ShapeGeometry(new THREE.Shape(turn([[-0.115, 0.6], [-0.115, 0.82], [0.115, 0.82], [0.115, 0.6]], a))), hole, -0.02).material.side = THREE.DoubleSide;
    // Fins of the black disc between two frames
    for (const s of [-0.13, 0.13]) add(solid(new THREE.Shape(turn([[-0.013, 0.64], [-0.02, 0.93], [0.02, 0.93], [0.013, 0.64]].reverse(), a + Math.PI / 5 + s)), 0.05, 0.008), black, -0.1);
  }
  add(solid(ring(0.945, 1), 0.05, 0.012), silver, -0.005);
  add(solid(new THREE.Shape().absarc(0, 0, 0.17, 0, 7), 0.045, 0.014), silver);
  // Grooves between neighbouring frames, from the hub outwards
  for (let k = 0; k < 5; k++) add(new THREE.ShapeGeometry(new THREE.Shape(turn([[-0.007, 0.115], [-0.02, 0.3], [0.02, 0.3], [0.007, 0.115]].reverse(), (k + 0.5) * Math.PI * 2 / 5))), black, 0.0605);
  add(solid(ring(0.074, 0.086), 0.02, 0.003), silver, 0.05);
  add(new THREE.CircleGeometry(0.076, 48), black, 0.068);
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), x = c.getContext('2d');
  x.strokeStyle = '#d5d8da'; x.lineWidth = 6; x.beginPath(); for (let i = 0; i < 9; i++) { const a = (i + 0.5) * Math.PI / 4; x.lineTo(64 + 56 * Math.cos(a), 64 + 56 * Math.sin(a)); } x.stroke();
  x.fillStyle = '#d5d8da'; x.font = '600 54px Barlow, sans-serif'; x.textAlign = 'center'; x.fillText('MG', 64, 83);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  add(new THREE.CircleGeometry(0.07, 48), new THREE.MeshStandardMaterial({ map, transparent: true, metalness: 0.4, roughness: 0.4 }), 0.0695);
  // Barrel behind the face
  add(new THREE.CylinderGeometry(0.99, 0.99, 0.6, 96, 1, true).rotateX(Math.PI / 2), black, -0.42);
  return g;
}
