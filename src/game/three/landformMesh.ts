// Build the rock faces, arches and cave openings used as landmarks.

import * as THREE from 'three';
import type { Landform, LevelData } from '../types';
import { paintMaterial } from './paintedMaterial';

const stoneColors = {
  forest: ['#81857a', '#9d957d', '#737e4e'],
  falls: ['#677e7a', '#90988b', '#637f56'],
  winter: ['#758b9c', '#acc1cc', '#e0ebec'],
  desert: ['#ae7451', '#dfac79', '#d3ae79'],
  lava: ['#4e4c59', '#776974', '#605862'],
  mountains: ['#747d84', '#a6a391', '#808466'],
};

export function createLandform(
  kind: Landform,
  region: NonNullable<LevelData['region']>,
  seed: number,
) {
  const [stone, seam, cap] = stoneColors[region].map((hex) => new THREE.Color(hex));
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const ink = new THREE.Color();
  const phase = (seed % 997) * 0.11;
  const size = 0.9 + (0.1 * (seed % 31)) / 30;

  function vertex(x: number, y: number, z: number, light: number, cover: number) {
    const band = Math.sin(10 * y + 1.4 * x + 0.6 * Math.sin(3 * z + phase) + phase);
    ink
      .copy(stone)
      .lerp(seam, 0.24 + 0.42 * THREE.MathUtils.smoothstep(band, 0.18, 0.96))
      .lerp(cap, cover)
      .multiplyScalar(light);
    positions.push(x * size, y * size, z * size);
    colors.push(ink.r, ink.g, ink.b);

    return colors.length / 3 - 1;
  }

  function slab(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    h: number,
    rz: number,
    tilt: number,
  ) {
    const first = positions.length / 3,
      sides = 11;

    for (const [radius, rise] of [
      [0.73, -0.4],
      [1, 0.16],
      [0.9, 0.63],
      [0.57, 0.94],
      [0.03, 1],
    ]) {
      for (let j = 0; j < sides; j++) {
        const a = (j * 2 * Math.PI) / sides + phase;
        const chip = 1 + 0.13 * Math.sin(3 * a + cx * 2) + 0.1 * Math.cos(5 * a + cz);
        const dx = rx * radius * Math.cos(a) * chip;
        const dz = rz * radius * Math.sin(a) * chip;

        vertex(
          cx + dx,
          cy + h * rise + dx * tilt + 0.08 * dz,
          cz + dz,
          0.71 + 0.29 * rise,
          0.32 * Math.max(0, rise),
        );
      }
    }

    for (let k = 0; k < 4; k++)
      for (let j = 0; j < sides; j++) {
        const a = first + k * sides + j,
          b = first + k * sides + ((j + 1) % sides);
        indices.push(a, a + sides, b, b, a + sides, b + sides);
      }

    for (let j = 1; j < sides - 1; j++)
      indices.push(first + 4 * sides, first + 4 * sides + j + 1, first + 4 * sides + j);
  }

  if (kind === 'spires') {
    const stacks = [
      [-0.54, -0.18, 0.8, 2.4],
      [0.72, -0.42, 0.52, 1.55],
      [0.38, 0.66, 0.42, 1.02],
    ];

    for (const [cx, cz, r, h] of stacks) {
      const first = positions.length / 3,
        sides = 24;
      const profile = [
        [-0.15, 1.12],
        [0.08, 1],
        [0.22, 0.68],
        [0.4, 0.65],
        [0.56, 0.46],
        [0.69, 0.43],
        [0.73, 0.61],
        [0.77, 0.78],
        [0.88, 0.76],
        [0.93, 0.64],
        [1, 0.03],
      ];

      for (const [t, radius] of profile) {
        for (let j = 0; j < sides; j++) {
          const a = (j * 2 * Math.PI) / sides;
          const groove = 1 + 0.1 * Math.sin(3 * a + phase + cx) + 0.045 * Math.sin(7 * a + t * 3);
          const x = cx + 0.16 * t + r * radius * groove * Math.cos(a);
          const z = cz + r * radius * groove * 0.84 * Math.sin(a);

          vertex(
            x,
            h * t + 0.035 * Math.sin(2 * a + phase) * radius,
            z,
            0.89 + 0.1 * t,
            t > 0.92 ? 0.45 : 0,
          );
        }
      }

      for (let k = 1; k < profile.length; k++)
        for (let j = 0; j < sides; j++) {
          const a = first + (k - 1) * sides + j;
          const b = first + (k - 1) * sides + ((j + 1) % sides);
          indices.push(a, a + sides, b, b, a + sides, b + sides);
        }

      const top = first + (profile.length - 1) * sides;
      for (let j = 1; j < sides - 1; j++) indices.push(top, top + j + 1, top + j);
    }
  } else {
    const cave = kind === 'cave';
    // Trace the inner vault out to the brow and return over the roof.
    const rings = cave
      ? [
          [0.015, 0.02, -0.94, 0.065],
          [0.52, 0.71, -0.8, 0.11],
          [0.83, 1.04, -0.29, 0.23],
          [0.94, 1.23, 0.47, 0.53],
          [1.05, 1.36, 0.86, 0.81],
          [1.31, 1.67, 0.84, 0.97],
          [1.64, 2.04, 0.42, 1],
          [1.73, 2.16, -0.09, 1],
          [1.59, 1.98, -0.62, 0.96],
          [1.08, 1.38, -1.08, 0.89],
          [0.02, 0.04, -1.38, 0.76],
        ]
      : [
          [0.96, 1.37, -0.55, 0.75],
          [0.91, 1.29, 0.04, 0.72],
          [1.01, 1.38, 0.5, 0.88],
          [1.24, 1.65, 0.64, 1],
          [1.66, 2.1, 0.39, 1],
          [1.69, 2.13, -0.17, 0.99],
          [1.47, 1.89, -0.63, 0.96],
          [1.17, 1.57, -0.68, 0.89],
        ];

    const segments = 28,
      stride = segments + 1;

    for (let k = 0; k < rings.length; k++) {
      const [w, h, depth, light] = rings[k];

      for (let j = 0; j <= segments; j++) {
        const a = (j * Math.PI) / segments;
        const rise = Math.sin(a);
        const side = Math.cos(a);
        const grain =
          0.06 * Math.cos(3 * a + phase) + 0.055 * Math.sin(5 * a + depth * 0.7 + phase);
        const x = w * side * (1 + grain) + 0.17 * rise;
        const y = h * Math.pow(rise, 0.78) * (1 + grain + 0.07 * side) - 0.19;
        const z = depth + 0.11 * Math.sin(3 * a + phase) + 0.16 * side;
        const crown =
          THREE.MathUtils.smoothstep(y, 1.24, 1.9) * (0.59 + 0.2 * Math.sin(a * 6 + phase));
        vertex(x, y, z, light, crown);
      }
    }

    const joins = cave ? rings.length - 1 : rings.length;

    for (let k = 0; k < joins; k++)
      for (let j = 0; j < segments; j++) {
        const a = k * stride + j,
          b = ((k + 1) % rings.length) * stride + j;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }

    slab(-1.21, 0.02, 0.34, 0.56, 0.58, 0.6, -0.22);
    slab(1.24, 0.11, -0.02, 0.44, 0.97, 0.65, -0.31);
    slab(-0.76, 1.29, -0.04, 0.66, 0.39, 0.53, 0.28);
    if (cave) {
      slab(-0.04, 0.04, 0.04, 0.93, 0.055, 0.99, 0.016);
      slab(-0.23, 0.045, 1.01, 0.35, 0.13, 0.27, -0.09);
    }
  }

  for (let j = 0; j < 12; j++) {
    const a = phase + j * 2.4;
    const gravel = 0.1 + 0.13 * (0.5 + 0.5 * Math.sin(j * 51 + phase));
    slab(1.48 * Math.cos(a), 0.015, 1.2 * Math.sin(a), gravel, gravel * 0.75, gravel * 0.83, 0.16);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = paintMaterial(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }),
    'outcrop',
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = kind;
  mesh.userData.atGroundLevel = true;
  mesh.castShadow = mesh.receiveShadow = true;

  return mesh;
}
