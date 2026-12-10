// Stone arches and parapets follow the span between the bridge footings.

import * as THREE from 'three';
import type { BridgeDesign } from '../bridgeDesigns';

export function stoneBridge(
  length: number,
  design: BridgeDesign,
  scale: number,
  seed: number,
  footing: (at: number, side: number) => number,
) {
  const positions: number[] = [],
    colors: number[] = [];
  const limestone = new THREE.Color(design.frame);
  const coping = new THREE.Color(design.trim);
  const paving = new THREE.Color(design.deck);
  const wornStone = new THREE.Color();
  type Point = [number, number, number];

  function face(a: Point, b: Point, c: Point, d: Point, ink: THREE.Color) {
    for (const v of [a, b, d, b, c, d]) {
      positions.push(...v);
      colors.push(ink.r, ink.g, ink.b);
    }
  }

  const bays = Math.max(1, Math.round(length / 4.8));
  const divisions = 16;
  const pieces = bays * divisions;
  const foot = Array.from({ length: bays + 1 }, (_, i) => {
    const at = (length * i) / bays;
    return Math.min(-0.45 * scale, footing(at, -0.95) - 0.08, footing(at, 0.95) - 0.08);
  });

  const soffit = (i: number) => {
    const bay = Math.min(bays - 1, Math.floor(i / divisions));
    const t = THREE.MathUtils.clamp((i - bay * divisions - 1) / (divisions - 2), 0, 1);
    const spring = THREE.MathUtils.lerp(foot[bay], foot[bay + 1], t);
    return THREE.MathUtils.lerp(spring, -0.16 * scale, Math.sqrt(Math.max(0, 4 * t * (1 - t))));
  };

  for (let i = 0; i < pieces; i++) {
    const x = (length * i) / pieces;
    const end = (length * (i + 1)) / pieces;
    const y = soffit(i);
    const next = soffit(i + 1);
    face([x, 0, 1], [end, 0, 1], [end, 0, -1], [x, 0, -1], paving);
    face([x, y, -1], [end, next, -1], [end, next, 1], [x, y, 1], limestone);

    for (const side of [-1, 1]) {
      const a = side === 1 ? x : end;
      const b = side === 1 ? end : x;
      const h = side === 1 ? y : next;
      const h2 = side === 1 ? next : y;
      const chip = ((Math.imul(seed + i * 3 + side, 0x45d9f3b) >>> 10) % 17) / 16;
      const outside = side,
        inside = side * (1 - 0.12 * scale);
      const top = (0.23 + (i % divisions === 0 ? 0.09 : 0) - 0.055 * design.wear * chip) * scale;
      wornStone.copy(coping).multiplyScalar(1 - 0.2 * design.wear * chip);
      face([a, h, outside], [b, h2, outside], [b, top, outside], [a, top, outside], limestone);
      face([b, 0, inside], [a, 0, inside], [a, top, inside], [b, top, inside], limestone);
      face([a, top, outside], [b, top, outside], [b, top, inside], [a, top, inside], wornStone);
      face([a, 0, inside], [a, 0, outside], [a, top, outside], [a, top, inside], coping);
      face([b, 0, outside], [b, 0, inside], [b, top, inside], [b, top, outside], coping);
    }

    if (i === 0) face([x, y, -1], [x, y, 1], [x, 0, 1], [x, 0, -1], limestone);
    if (i === pieces - 1)
      face([end, next, 1], [end, next, -1], [end, 0, -1], [end, 0, 1], limestone);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  return geometry;
}
