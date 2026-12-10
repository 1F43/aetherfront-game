// Roadside props combine their parts into one geometry per model.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sweptRoof } from './architectureForms';

type VillageProp =
  | 'arch'
  | 'rubble'
  | 'ruin'
  | 'barrel'
  | 'crate'
  | 'hay'
  | 'hay_cart'
  | 'street_lamp'
  | 'well'
  | 'yard_rail';

export function villageCraft(kind: VillageProp) {
  const pieces: THREE.BufferGeometry[] = [];
  const oak = '#917453';
  const dark = '#695944';
  const chalk = '#b9ab92';
  const slate = '#6c7a81';
  const straw = '#d3b576';

  function add(geo: THREE.BufferGeometry, ink: string, x: number, y: number, z: number) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    const rgb = new Float32Array(g.attributes.position.count * 3);
    const color = new THREE.Color(ink);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    pieces.push(g);
  }

  const block = (
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
  ) => add(new THREE.BoxGeometry(w, h, d).rotateZ(angle), c, x, y, z);

  const drum = (
    c: string,
    x: number,
    y: number,
    z: number,
    top: number,
    base: number,
    h: number,
    sides = 10,
  ) => add(new THREE.CylinderGeometry(top, base, h, sides), c, x, y, z);

  const pebble = (
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
  ) => add(new THREE.IcosahedronGeometry(1, 0).scale(w, h, d).rotateZ(angle), c, x, y, z);

  switch (kind) {
    case 'crate':
      for (let i = 0; i < 5; i++)
        block(i % 2 ? oak : '#a78963', (i - 2) * 0.183, 0.35, 0, 0.176, 0.69, 0.74);
      for (const z of [-0.39, 0.39]) {
        for (const y of [0.09, 0.62]) block(dark, 0, y, z, 0.98, 0.09, 0.064);
        block(straw, 0, 0.35, z, 0.09, 0.9, 0.05, -0.85);
      }
      break;

    case 'barrel':
      add(
        new THREE.LatheGeometry(
          [
            [0.32, 0],
            [0.42, 0.14],
            [0.47, 0.48],
            [0.43, 0.76],
            [0.34, 0.88],
          ].map(([x, y]) => new THREE.Vector2(x, y)),
          12,
        ),
        oak,
        0,
        0,
        0,
      );
      for (const [y, r] of [
        [0.14, 0.43],
        [0.71, 0.45],
      ])
        drum(slate, 0, y, 0, r, r, 0.058, 12);
      drum(dark, 0, 0.86, 0, 0.35, 0.36, 0.05);
      drum(straw, 0.13, 0.9, 0.085, 0.06, 0.06, 0.04, 7);
      break;

    case 'well':
      add(
        new THREE.LatheGeometry(
          [
            [0.46, 0],
            [0.45, 0.31],
            [0.5, 0.34],
            [0.5, 0.42],
            [0.34, 0.42],
            [0.34, 0.04],
          ].map(([x, y]) => new THREE.Vector2(x, y)),
          12,
        ),
        chalk,
        0,
        0,
        0,
      );
      for (const x of [-0.34, 0.34]) block(dark, x, 0.58, 0, 0.078, 0.85, 0.09);
      add(sweptRoof(0.73, 1.02, 0.27).rotateY(Math.PI / 2), '#a77a60', 0, 0.95, 0);
      add(new THREE.CylinderGeometry(0.073, 0.073, 0.78, 10).rotateZ(Math.PI / 2), oak, 0, 0.68, 0);
      block(straw, 0.08, 0.48, 0, 0.017, 0.37, 0.017);
      drum(oak, 0.08, 0.31, 0, 0.105, 0.081, 0.15);
      break;

    case 'street_lamp':
      drum(chalk, -0.13, 0.12, 0, 0.13, 0.19, 0.24, 7);
      block(dark, -0.13, 0.65, 0, 0.086, 1.18, 0.086);
      block(oak, 0.046, 1.2, 0, 0.45, 0.074, 0.09);
      block(dark, 0.04, 1.08, 0, 0.042, 0.31, 0.05, -0.75);
      block('#d8ac65', 0.23, 0.94, 0, 0.19, 0.22, 0.18);
      drum(slate, 0.23, 1.1, 0, 0.025, 0.18, 0.13, 4);
      block(slate, 0.23, 0.81, 0, 0.23, 0.045, 0.22);
      break;

    case 'yard_rail':
      for (const x of [-0.45, 0.44]) {
        block(oak, x, 0.27, 0, 0.095, 0.54, 0.1);
        drum(dark, x, 0.57, 0, 0.012, 0.069, 0.085, 4);
      }
      for (const y of [0.18, 0.4]) {
        block('#aa9069', 0, y, 0, 0.94, 0.066, 0.055, -0.035);
        for (const side of [-1, 1]) {
          block('#816a51', -0.17, y + 0.012, side * 0.028, 0.29, 0.012, 0.006, -0.052);
          block('#c1a582', 0.19, y - 0.015, side * 0.028, 0.16, 0.009, 0.006, -0.018);
        }
      }
      break;
    case 'hay':

    case 'hay_cart':
      for (let i = 0; i < 3; i++) {
        const z = (i - 1) * 0.24;
        const lift = kind === 'hay_cart' ? 0.25 : 0;
        add(
          new THREE.CylinderGeometry(0.19, 0.22, 0.74, 7).rotateZ(1.52),
          i % 2 ? straw : '#c3a16c',
          0,
          lift + 0.21,
          z,
        );

        block(dark, 0.17, lift + 0.389, z, 0.046, 0.049, 0.21);
      }
      if (kind === 'hay_cart') {
        block(oak, 0, 0.24, 0, 0.85, 0.11, 0.88);

        for (const x of [-0.46, 0.46])
          add(
            new THREE.CylinderGeometry(0.23, 0.23, 0.069, 10).rotateZ(Math.PI / 2),
            dark,
            x,
            0.23,
            0,
          );

        for (const x of [-0.23, 0.23]) block(oak, x, 0.23, 0.57, 0.06, 0.055, 0.66);
      }
      break;
    case 'arch':

    case 'ruin':
      for (const x of [-0.43, 0.43]) {
        const n = kind === 'ruin' && x > 0 ? 2 : 5;

        for (let i = 0; i < n; i++)
          block(
            i % 2 ? chalk : '#a69d89',
            x,
            i * 0.16 + 0.08,
            0,
            0.21 + (i % 2) * 0.04,
            0.155,
            0.28,
          );

        block(chalk, x, 0.06, 0, 0.32, 0.12, 0.35);
      }
      for (let i = 0; i < (kind === 'ruin' ? 3 : 9); i++) {
        const angle = (Math.PI * (i + 0.5)) / 9;
        block(
          i === 4 ? '#d0bda0' : chalk,
          -Math.cos(angle) * 0.43,
          0.77 + Math.sin(angle) * 0.43,
          0,
          0.18,
          0.22,
          0.3,
          Math.PI / 2 - angle,
        );
      }
      break;

    case 'rubble':
      for (let n = 0; n < 7; n++)
        pebble(
          n % 2 ? chalk : '#969382',
          Math.sin(n * 2.4) * 0.32,
          0.07,
          Math.cos(n * 2.4) * 0.28,
          0.14 + n * 0.012,
          0.11,
          0.15,
          n * 0.71,
        );
      break;
  }

  const geometry = mergeGeometries(pieces)!;
  pieces.forEach((g) => g.dispose());
  return geometry;
}
