// Meadow colors and fern growth along woodland edges.

import * as THREE from 'three';
import type { LevelData } from '../types';
import { soilNoise } from './roadSurface';

export function woodlandEdges(level: LevelData) {
  const seed = level.landscapeSeed ?? 59;
  const banks = new Map<number, { x: number; z: number }[]>();
  level.tiles.forEach((tile, id) => {
    if (tile !== 'rock' && tile !== 'forest') return;
    const col = id % level.width;
    const row = Math.floor(id / level.width);
    const root = { x: col * 2 + 1, z: row * 2 + 1 };

    for (let j = Math.max(0, row - 2); j <= Math.min(level.height - 1, row + 2); j++)
      for (let i = Math.max(0, col - 2); i <= Math.min(level.width - 1, col + 2); i++) {
        const cell = j * level.width + i;
        const points = banks.get(cell) ?? [];
        points.push(root);
        banks.set(cell, points);
      }
  });

  return (x: number, z: number) => {
    const col = THREE.MathUtils.clamp(Math.floor(x / 2), 0, level.width - 1);
    const row = THREE.MathUtils.clamp(Math.floor(z / 2), 0, level.height - 1);
    const points = banks.get(row * level.width + col);
    if (!points) return 0;
    let distance = 24;
    for (const root of points) distance = Math.min(distance, (x - root.x) ** 2 + (z - root.z) ** 2);

    const verge = Math.sqrt(distance) + 0.9 * (soilNoise(x * 0.61, z * 0.61, seed + 84) - 0.5);
    return (
      THREE.MathUtils.smoothstep(verge, 0.28, 1.14) *
      (1 - THREE.MathUtils.smoothstep(verge, 1.55, 3.9))
    );
  };
}

export const grassStand = { common: 0, fresh: 1, shaded: 2, dry: 3 } as const;
export const meadowPalettes = {
  forest: ['#9eac65', '#88aa68', '#688561', '#c4b678'],
  falls: ['#497656', '#588960', '#3d6356', '#889359'],
  mountains: ['#929874', '#919c6c', '#747f6d', '#a6a078'],
};

export function fernFronds() {
  const points: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];

  for (let arm = 0; arm < 8; arm++) {
    const angle = arm * 2.39996,
      reach = 0.46 + 0.13 * Math.sin(arm * 5);
    const dx = Math.cos(angle),
      dz = Math.sin(angle);

    function point(t: number, side: number, height: number, brightness: number) {
      points.push(
        dx * reach * t - dz * side,
        (0.39 + 0.08 * Math.cos(arm)) * Math.sin(t * 2.53) + height,
        dz * reach * t + dx * side,
      );
      normals.push(dx * 0.22, 0.97, dz * 0.22);
      colors.push(brightness * 0.87, brightness * 1.06, brightness * 0.88);
    }

    for (let j = 0; j < 7; j++) {
      const t = j / 8,
        next = (j + 1) / 8,
        width = 0.15 * Math.sin((t + 0.09) * Math.PI);
      point(t, -0.01, 0, 0.8);
      point(t, 0.01, 0, 0.8);
      point(next, 0.006, 0, 0.9);
      point(t, -0.01, 0, 0.8);
      point(next, 0.006, 0, 0.9);
      point(next, -0.006, 0, 0.9);

      for (const side of [-1, 1]) {
        point(t, 0, 0, 0.88);
        point(t + 0.045, side * width * 0.66, 0.028, 1.04);
        point(next + 0.075, side * width, -0.008, 1.13);
        point(t, 0, 0, 0.88);
        point(next + 0.075, side * width, -0.008, 1.13);
        point(t + 0.09, side * width * 0.18, 0.012, 0.95);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

  return geometry;
}
