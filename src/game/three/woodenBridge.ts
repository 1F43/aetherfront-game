// Plank and trestle bridges share the same timber geometry builder.

import * as THREE from 'three';
import type { BridgeDesign } from '../bridgeDesigns';

type Height = (along: number, side: number) => number;

export function woodenBridge(
  length: number,
  design: BridgeDesign,
  seed: number,
  footing: Height,
  scale: number,
) {
  const width = 2;
  const trestle = design.style === 'trestle';
  const box = new THREE.BoxGeometry();
  const vertices = box.getAttribute('position');
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tint = new THREE.Color();

  function timber(
    along: number,
    side: number,
    offset: number,
    run: number,
    depth: number,
    breadth: number,
    color: THREE.ColorRepresentation,
    slope = 0,
    chippedEnd = 0,
  ) {
    const base = positions.length / 3;
    tint.set(color);

    for (let i = 0; i < vertices.count; i++) {
      const dx = vertices.getX(i) * run,
        at = along + dx;
      const chip = dx > 0 && vertices.getZ(i) * chippedEnd > 0 ? chippedEnd : 0;
      const across = side + vertices.getZ(i) * breadth - chip;
      positions.push(at, offset + vertices.getY(i) * depth + dx * slope, across);
      colors.push(tint.r, tint.g, tint.b);
    }

    for (const index of box.index!.array) indices.push(base + index);
  }

  const fresh = new THREE.Color(design.deck);
  const silver = new THREE.Color('#918d7e');
  const board = new THREE.Color();
  const count = Math.max(2, Math.round(length / (trestle ? 0.31 : 0.38)));
  const pitch = length / count;

  for (let i = 0; i < count; i++) {
    const grain = Math.imul(i + seed + 1, 0x45d9f3b) >>> 0;
    const side = ((grain % 17) / 16 - 0.5) * (0.014 + 0.055 * design.wear);
    const worn = ((grain >>> 17) % 19) / 18;
    board
      .copy(fresh)
      .lerp(silver, design.wear * (0.15 + 0.64 * worn))
      .multiplyScalar(0.75 + (0.27 * ((grain >>> 9) % 11)) / 10);
    if (grain % 13 === 0) board.copy(fresh);

    const chip = grain % 7 === 0 ? design.wear * (grain % 2 ? -0.11 : 0.11) : 0;
    timber(
      (i + 0.5) * pitch,
      side,
      -0.06 * scale,
      pitch - 0.012,
      0.12 * scale,
      width,
      board,
      0,
      chip,
    );
  }

  const margin = Math.min(0.42, length * 0.12);
  const bays = Math.max(1, Math.ceil((length - 2 * margin) / (trestle ? 2.1 : 2.9)));
  const bay = (length - 2 * margin) / bays;
  const rail = (trestle ? 0.59 : 0.39) * scale,
    frame = design.frame;

  for (const side of [-1, 1].map((sign) => sign * (width * 0.5 - 0.12))) {
    for (let i = 0; i <= bays; i++) {
      const at = margin + i * bay;
      const foot = Math.min(-0.32 * scale, footing(at, side) - 0.13);
      const cap = rail + 0.055 * scale;
      timber(at, side, (cap + foot) / 2, 0.14 * scale, cap - foot, 0.14 * scale, frame);
      if (trestle && side > 0)
        timber(at, 0, -0.28 * scale, 0.17 * scale, 0.14 * scale, width + 0.05, frame);
      if (i === bays) continue;

      const middle = at + bay / 2;
      timber(middle, side, -0.17 * scale, bay + 0.03, 0.19 * scale, 0.15 * scale, frame);
      timber(middle, side, rail, bay + 0.06, 0.09 * scale, 0.105 * scale, design.trim);
      if (trestle) {
        const knee = Math.min(0.6, -foot - 0.28, bay * 0.34);
        if (knee > 0.16) timber(at + knee / 2, side, -0.25 - knee / 2, knee, 0.14, 0.14, frame, 1);
        timber(
          middle,
          side,
          rail * 0.5,
          bay,
          0.078 * scale,
          0.074 * scale,
          frame,
          (rail * 0.76) / bay,
        );

        timber(
          middle,
          side + 0.04 * scale,
          rail * 0.5,
          bay,
          0.078 * scale,
          0.074 * scale,
          frame,
          (-rail * 0.76) / bay,
        );
      }
    }
  }

  box.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);

  return geometry;
}
