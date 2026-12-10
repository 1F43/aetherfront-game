// Shape arches, roof profiles and extensions for village buildings.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function sweptRoof(width: number, depth: number, rise: number) {
  const half = width / 2;
  const profile = new THREE.Shape()
    .moveTo(-half, -0.035)
    .lineTo(-half, 0.018)
    .lineTo(-half * 0.76, rise * 0.16)
    .lineTo(-half * 0.24, rise * 0.8)
    .lineTo(-0.032, rise)
    .lineTo(0.032, rise)
    .lineTo(half * 0.24, rise * 0.8)
    .lineTo(half * 0.76, rise * 0.16)
    .lineTo(half, 0.018)
    .lineTo(half, -0.035)
    .lineTo(0, rise - 0.09)
    .closePath();

  const roof = new THREE.ExtrudeGeometry(profile, {
    depth,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelThickness: 0.016,
    bevelSize: 0.018,
  }).translate(0, 0, -depth * 0.5);

  const p = roof.attributes.position;

  for (let i = 0; i < p.count; i++) {
    const along = Math.min(1, Math.abs(p.getZ(i)) / (depth * 0.5));
    p.setY(i, p.getY(i) + (0.024 * along * along - 0.018) * (1 - Math.abs(p.getX(i)) / half));
  }

  roof.computeVertexNormals();
  return roof;
}

function roundArch(w: number, h: number, depth: number) {
  const r = w * 0.5,
    spring = h - r;
  const shape = new THREE.Shape().moveTo(-r, 0).lineTo(r, 0).lineTo(r, spring);
  shape.absarc(0, spring, r, 0, Math.PI, false).closePath();

  return new THREE.ExtrudeGeometry(shape, { depth, curveSegments: 6, bevelEnabled: false });
}

type Wing = 'byre' | 'gallery' | 'cloister';

export function wingGeometry(kind: Wing) {
  const parts: THREE.BufferGeometry[] = [];

  function add(g: THREE.BufferGeometry, ink: string, x: number, y: number, z: number) {
    g.deleteAttribute('uv');
    const piece = g.index ? g.toNonIndexed() : g;
    if (piece !== g) g.dispose();
    piece.translate(x, y, z);
    const c = new THREE.Color(ink);
    const rgb = new Float32Array(piece.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    piece.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    parts.push(piece);
  }

  const box = (w: number, h: number, d: number, ink: string, x: number, y: number, z: number) =>
    add(new THREE.BoxGeometry(w, h, d), ink, x, y, z);
  const byre = kind === 'byre',
    cloister = kind === 'cloister';
  const length = byre ? 1.98 : 1.72;
  const depth = byre ? 1.06 : 0.91;
  const eaves = byre ? 0.95 : cloister ? 0.88 : 1.13;
  const roofInk = byre ? '#aa7962' : cloister ? '#717c87' : '#9b7160';
  box(length, 0.42, depth, '#acaa9c', 0, -0.06, 0);
  box(length, 0.14, depth + 0.04, '#b8ad94', 0, 0.13, 0);

  if (byre) {
    box(length - 0.04, eaves - 0.14, depth - 0.05, '#d2bfa0', 0, (eaves + 0.14) * 0.5, 0);

    for (const end of [-1, 1]) {
      const z = end * depth * 0.5;
      box(0.69, 0.7, 0.073, '#736252', 0.24, 0.5, z);
      for (const side of [-1, 1])
        box(0.28, 0.61, 0.062, '#89735b', 0.24 + side * 0.157, 0.48, z + end * 0.047);
      box(0.69, 0.058, 0.07, '#65584c', 0.24, 0.39, z + end * 0.075);
      box(0.29, 0.25, 0.08, '#585953', -0.61, 0.6, z);
    }
  } else {
    for (const end of [-1, 1]) {
      const z = end * depth * 0.49;
      const wall = new THREE.Shape()
        .moveTo(-length * 0.5, 0)
        .lineTo(-length * 0.5, eaves)
        .lineTo(length * 0.5, eaves)
        .lineTo(length * 0.5, 0);
      const bay = length / 3;

      for (let i = 2; i >= 0; i--) {
        const mid = (i - 1) * bay,
          radius = bay * 0.37,
          spring = eaves * 0.57;
        wall.lineTo(mid + radius, 0).lineTo(mid + radius, spring);
        wall.absarc(mid, spring, radius, 0, Math.PI, false);
        wall.lineTo(mid - radius, 0);
      }

      wall.closePath();
      add(
        new THREE.ExtrudeGeometry(wall, { depth: 0.115, curveSegments: 6, bevelEnabled: false }),
        '#b4b1a3',
        0,
        0.14,
        z - 0.058,
      );

      for (let i = 0; i < 4; i++)
        box(0.16, 0.064, 0.18, '#c8bca6', (i - 1.5) * bay, 0.14 + eaves * 0.57, z);
    }

    box(length - 0.12, eaves * 0.86, 0.11, '#8d8171', 0, 0.13 + eaves * 0.42, -depth * 0.16);
    for (const x of [-length * 0.31, 0, length * 0.31])
      add(roundArch(0.2, 0.41, 0.03), '#595b55', x, 0.3, -depth * 0.16 + 0.055);
  }

  const wallTop = byre ? eaves : eaves + 0.14;
  box(length + 0.07, 0.085, depth + 0.065, '#806e5a', 0, wallTop, 0);
  const rise = byre ? 0.43 : 0.34;
  const roofWidth = depth + 0.24;
  const roofDepth = length + 0.19;
  const gable = new THREE.Shape()
    .moveTo(-depth * 0.51, 0)
    .lineTo(depth * 0.51, 0)
    .lineTo(0, rise - 0.014)
    .closePath();

  add(
    new THREE.ExtrudeGeometry(gable, { depth: length, bevelEnabled: false })
      .translate(0, 0, -length * 0.5)
      .rotateY(Math.PI / 2),
    '#c9b79b',
    0,
    wallTop + 0.04,
    0,
  );

  add(sweptRoof(roofWidth, roofDepth, rise).rotateY(Math.PI / 2), roofInk, 0, wallTop + 0.054, 0);
  const merged = mergeGeometries(parts)!;
  parts.forEach((part) => part.dispose());
  return merged;
}
