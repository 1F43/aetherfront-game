// Assemble cottages from a shared set of walls, roofs, doors and windows.

import * as THREE from 'three';
import { sweptRoof } from './architectureForms';
import { windowGlass, windowStep } from './villageFacade';
import type { LevelData } from '../types';
import { villageDoorOffset } from '../villageFrontage';

type Region = NonNullable<LevelData['region']>;
export type HouseKind = 'cottage' | 'farmhouse' | 'workshop' | 'hall' | 'bakehouse' | 'chapel';

const plaster = ['#d9c8a6', '#cfb599', '#dfcfb5', '#c1b49b'];
const timber = '#775e48',
  trim = '#9e8060',
  stone = '#afa695';

const roofs: Record<Region, string[]> = {
  forest: ['#788691', '#b27c61', '#977461'],
  falls: ['#697b84', '#88836f', '#9b735f'],
  mountains: ['#6b7880', '#84838a', '#947768'],
  winter: ['#758595', '#656e81', '#907968'],
  desert: ['#bd896b', '#ba9a73', '#9f7664'],
  lava: ['#766a74', '#946b5c', '#68717a'],
};

class Assembly {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private transform = new THREE.Object3D();
  private normalMatrix = new THREE.Matrix3();
  private point = new THREE.Vector3();
  private color = new THREE.Color();

  put(
    g: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    w = 1,
    h = 1,
    d = 1,
    turn = 0,
    ink?: string,
    tilt = 0,
  ) {
    this.transform.position.set(x, y, z);
    this.transform.rotation.set(0, turn, tilt, 'YXZ');
    this.transform.scale.set(w, h, d);
    this.transform.updateMatrix();
    const matrix = this.transform.matrix,
      src = g.attributes;
    this.normalMatrix.getNormalMatrix(matrix);
    if (ink) this.color.set(ink);

    for (let i = 0; i < (g.index?.count ?? src.position.count); i++) {
      const j = g.index ? g.index.getX(i) : i;
      this.point
        .fromBufferAttribute(src.position, j)
        .applyMatrix4(matrix)
        .toArray(this.positions, this.positions.length);
      this.point
        .fromBufferAttribute(src.normal, j)
        .applyNormalMatrix(this.normalMatrix)
        .toArray(this.normals, this.normals.length);
      if (!ink) this.color.fromBufferAttribute(src.color, j);
      this.color.toArray(this.colors, this.colors.length);
    }
  }

  finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));

    return g;
  }
}

export function houseRoll(seed: number, cell: number, salt: number) {
  let n = seed ^ Math.imul(cell + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca77);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function createHouseKit() {
  const cube = new THREE.BoxGeometry(),
    roof = sweptRoof(1, 1, 0.5);
  const gableShape = new THREE.Shape().moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0, 0.5).closePath();
  const gable = new THREE.ExtrudeGeometry(gableShape, { depth: 1, bevelEnabled: false }).translate(
    0,
    0,
    -0.5,
  );
  const hip = new THREE.BufferGeometry();
  const a = [-0.5, 0, 0.5];
  const b = [0.5, 0, 0.5];
  const c = [0.5, 0, -0.5];
  const d = [-0.5, 0, -0.5];
  const e = [0, 0.5, 0.27];
  const f = [0, 0.5, -0.27];

  hip.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [a, b, e, b, c, f, b, f, e, c, d, f, d, a, e, d, e, f, a, d, c, a, c, b].flat(),
      3,
    ),
  );

  hip.computeVertexNormals();
  const dome = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const cap = new THREE.ConeGeometry(0.71, 1, 4).rotateY(Math.PI / 4);
  const arch = new THREE.Shape().moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0.5, 0.61);
  arch.absellipse(0, 0.61, 0.5, 0.39, 0, Math.PI, false, 0).closePath();
  const opening = new THREE.ExtrudeGeometry(arch, {
    depth: 1,
    curveSegments: 6,
    bevelEnabled: false,
  }).translate(0, 0, -0.5);

  const box = (
    part: Assembly,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tilt = 0,
  ) => part.put(cube, x, y, z, w, h, d, 0, color, tilt);

  function window(shutters: boolean) {
    const p = new Assembly();
    box(p, timber, 0, 0, 0, 0.255, 0.34, 0.048);
    box(p, windowGlass, 0, 0, 0.031, 0.195, 0.266, 0.026);
    box(p, trim, 0, 0, 0.051, 0.024, 0.27, 0.019);
    box(p, trim, 0, 0.021, 0.051, 0.196, 0.024, 0.019);
    box(p, stone, 0, -0.177, 0.022, 0.29, 0.037, 0.095);

    if (shutters)
      for (const side of [-1, 1]) {
        box(p, '#78846f', side * 0.174, 0, 0.001, 0.086, 0.298, 0.035);
        for (const y of [-0.094, 0.094])
          box(p, '#586753', side * 0.174, y, 0.021, 0.088, 0.018, 0.018);
      }

    return p.finish();
  }

  function doorway(arched: boolean) {
    const p = new Assembly(),
      shape = arched ? opening : cube;
    p.put(shape, 0, arched ? 0 : 0.3, 0, 0.324, 0.6, 0.055, 0, arched ? stone : timber);
    p.put(shape, 0, arched ? 0.015 : 0.28, 0.035, 0.247, 0.53, 0.037, 0, '#84684c');
    for (const x of [-0.061, 0, 0.061]) box(p, '#715a46', x, 0.236, 0.057, 0.007, 0.4, 0.01);
    for (const y of [0.14, 0.385]) box(p, trim, -0.037, y, 0.059, 0.156, 0.027, 0.014);
    box(p, '#594c3e', 0.078, 0.27, 0.06, 0.03, 0.034, 0.022);
    box(p, windowStep, 0, 0.021, 0.068, 0.39, 0.065, 0.19);

    return p.finish();
  }

  const windows = [window(false), window(true)];
  const doors = [doorway(false), doorway(true)];
  const parts = [cube, roof, gable, hip, dome, cap, opening, ...windows, ...doors];
  const cache = new Map<string, THREE.BufferGeometry>();

  function build(kind: HouseKind, region: Region, seed: number, cell: number, mainStreet: boolean) {
    const address = [kind, region, seed, cell, mainStreet].join('/');
    const existing = cache.get(address);
    if (existing) return existing;
    const pick = (salt: number) => houseRoll(seed, cell, salt);
    const p = new Assembly();
    const wall = plaster[Math.floor(pick(4) * plaster.length)];
    const tiles = roofs[region][Math.floor(pick(5) * 3)];
    const heightRoll = pick(1) + (mainStreet ? 0.12 : 0);

    const floors =
      kind === 'hall'
        ? heightRoll > 0.52
          ? 3
          : 2
        : kind === 'chapel' || kind === 'bakehouse'
          ? 1
          : heightRoll > 0.91 && kind !== 'farmhouse'
            ? 3
            : heightRoll > (kind === 'workshop' ? 0.42 : 0.64)
              ? 2
              : 1;

    const w =
      (kind === 'farmhouse' || kind === 'hall' ? 1.3 : 1.06) +
      (kind === 'cottage' && floors === 1 ? 0.53 : 0.31) * pick(2);
    const depth = 0.94 + 0.41 * pick(3);
    const step = 0.65 + 0.09 * pick(7),
      base = 0.14;
    let top = base,
      width = w,
      length = depth;
    const cross = kind === 'farmhouse' || pick(11) < 0.43;
    const wing = kind !== 'chapel' && kind !== 'bakehouse' && pick(12) < 0.45;
    const doorX = villageDoorOffset(kind),
      baySide = doorX > 0 ? -1 : 1;

    function roofAt(
      x: number,
      y: number,
      z: number,
      w: number,
      d: number,
      rise: number,
      turn: number,
      hipped: boolean,
    ) {
      if (!hipped) {
        p.put(gable, x, y - 0.003, z, w, rise * 2, d, turn, wall);
        if (w > 0.75)
          for (const sign of [-1, 1]) {
            const vz = sign * (d * 0.5 + 0.008);
            p.put(
              cube,
              x + Math.sin(turn) * vz,
              y + rise * 0.36,
              z + Math.cos(turn) * vz,
              0.115,
              rise * 0.27,
              0.024,
              turn,
              '#675743',
            );

            p.put(
              cube,
              x + Math.sin(turn) * vz,
              y + rise * 0.36,
              z + Math.cos(turn) * vz,
              0.125,
              0.022,
              0.032,
              turn,
              trim,
            );
          }
      }

      p.put(hipped ? hip : roof, x, y, z, w + 0.12, rise * 2, d + 0.13, turn, tiles);
      const span = (d + 0.13) * (hipped ? 0.55 : 1);
      const count = Math.max(2, Math.round(span / 0.23));

      for (let i = 0; i < count; i++) {
        const along = ((i + 0.5) / count - 0.5) * span;
        p.put(
          cube,
          x + Math.sin(turn) * along,
          y + rise + 0.002,
          z + Math.cos(turn) * along,
          0.072,
          0.055,
          span / count - 0.008,
          turn,
          tiles,
        );
      }
    }

    box(p, stone, 0, -0.075, 0, width + 0.05, 0.45, length + 0.05);

    for (let floor = 0; floor < floors; floor++) {
      if (floor === 1) {
        width += 0.09;
        length += 0.075;
      }
      const h = floor === 0 ? 0.78 + 0.09 * pick(8) : step;
      box(p, floor === 0 && kind === 'chapel' ? stone : wall, 0, top + h / 2, 0, width, h, length);
      box(p, timber, 0, top + 0.027, 0, width + 0.032, 0.055, length + 0.032);

      for (const end of [-1, 1])
        for (const side of [-1, 1])
          box(
            p,
            timber,
            side * (width / 2 - 0.022),
            top + h / 2,
            end * (length / 2 - 0.017),
            0.059,
            h,
            0.071,
          );

      const y = top + h * 0.54;
      if (floor > 0)
        for (const side of [-1, 1]) {
          box(
            p,
            trim,
            side * (width * 0.5 - 0.12),
            top + 0.13,
            length * 0.5 + 0.006,
            0.045,
            0.31,
            0.047,
            -side * 0.64,
          );
        }

      for (const side of [-1, 1]) {
        const x = side * width * 0.235;
        if (floor > 0 || (!wing && kind !== 'bakehouse' && (side === baySide || kind === 'chapel')))
          p.put(windows[Number(floor === 0 && kind !== 'chapel')], x, y, length / 2 + 0.014);
        p.put(windows[0], x, y, -length / 2 - 0.014, 1, 1, 1, Math.PI);

        p.put(
          windows[Number(floor === 0 && pick(9) > 0.53)],
          side * (width / 2 + 0.014),
          y,
          0,
          1,
          1,
          1,
          (side * Math.PI) / 2,
        );
      }

      top += h;
    }

    p.put(doors[Number(kind === 'chapel' || pick(10) < 0.31)], doorX, 0.06, depth / 2 + 0.026);
    const hipped = kind !== 'chapel' && pick(15) < 0.26;
    const rise = (region === 'winter' ? 0.5 : 0.36) + 0.22 * pick(6);
    roofAt(
      0,
      top,
      0,
      cross ? length : width,
      cross ? width : length,
      rise,
      cross ? Math.PI / 2 : 0,
      hipped,
    );

    if (wing) {
      const bw = Math.min(0.49 + 0.16 * pick(13), w * 0.5 + Math.abs(doorX) - 0.28);
      const bx = baySide * (w / 2 - bw * 0.5);
      const bz = depth / 2 - 0.09;
      const by = 0.71 + 0.07 * pick(14);
      box(p, wall, bx, by * 0.5, bz, bw, by, 0.55);
      p.put(windows[0], bx, by * 0.57, bz + 0.28);
      roofAt(bx, by, bz, bw, 0.58, 0.31, 0, false);
    } else if (kind === 'workshop' || kind === 'farmhouse') {
      const z = depth / 2 + 0.1;
      for (const x of [-0.4, 0.4]) box(p, timber, x, 0.33, z + 0.13, 0.045, 0.66, 0.045);
      p.put(cube, 0, 0.69, z, 0.91, 0.047, 0.34, 0, kind === 'workshop' ? '#88927b' : tiles);
      if (kind === 'workshop') box(p, trim, -0.27, 0.27, z, 0.34, 0.061, 0.17);
    }

    if (cross && !hipped && floors > 1 && pick(16) > 0.42) {
      const dx = -0.21 * width,
        dz = length * 0.31,
        floor = top + rise * 0.23;
      box(p, wall, dx, floor + 0.1, dz, 0.35, 0.24, 0.32);
      p.put(windows[0], dx, floor + 0.13, dz + 0.165, 0.64, 0.62, 0.7);
      roofAt(dx, floor + 0.22, dz, 0.37, 0.34, rise * 0.47, 0, false);
    }

    if (kind === 'workshop') {
      box(p, timber, -width * 0.46, 0.84, depth * 0.5 + 0.1, 0.043, 0.046, 0.24);
      box(p, '#927250', -width * 0.46, 0.73, depth * 0.5 + 0.18, 0.055, 0.17, 0.23);
    }

    if (kind === 'cottage' || kind === 'farmhouse') {
      const corner = -baySide * (w * 0.5 - 0.055);

      for (let j = 0; j < 3; j++)
        box(
          p,
          j % 2 ? stone : '#beae97',
          corner,
          0.16 + j * 0.102,
          depth * 0.5 - 0.018,
          j % 2 ? 0.1 : 0.15,
          0.087,
          0.11,
        );

      if (!wing && pick(25) > 0.35) {
        const wx = baySide * w * 0.235,
          z = depth * 0.5 + 0.063;
        box(p, trim, wx, 0.35, z, 0.34, 0.064, 0.11);
        for (let j = -1; j <= 1; j++)
          p.put(dome, wx + j * 0.091, 0.38, z, 0.063, 0.071, 0.053, 0, j ? '#889362' : '#697f54');
      }
    }

    if (kind === 'chapel') {
      const bx = w * 0.2,
        bz = -depth * 0.18,
        baseY = top + 0.17;
      box(p, stone, bx, baseY + 0.2, bz, 0.39, 0.49, 0.41);

      for (const side of [-1, 1])
        for (const end of [-1, 1])
          box(p, timber, bx + side * 0.15, baseY + 0.58, bz + end * 0.15, 0.052, 0.35, 0.052);

      p.put(dome, bx, baseY + 0.57, bz, 0.105, 0.135, 0.105, 0, '#978164');
      p.put(cap, bx, baseY + 0.99, bz, 0.52, 0.52, 0.52, 0, tiles);
    } else if (kind === 'bakehouse') {
      const bx = width * 0.25,
        bz = depth * 0.49;
      box(p, stone, bx, 0.18, bz, 0.48, 0.38, 0.44);
      p.put(dome, bx, 0.37, bz, 0.255, 0.3, 0.255, 0, '#b47d60');
      p.put(opening, bx, 0.23, bz + 0.214, 0.235, 0.18, 0.04, 0, '#514739');
    }

    if (kind !== 'chapel') {
      const x = 0.23 * width * (pick(17) < 0.5 ? -1 : 1),
        z = -length * 0.22;
      box(p, '#987966', x, top + rise * 0.73, z, 0.155, rise + 0.22, 0.18);
      box(p, stone, x, top + rise * 1.23 + 0.105, z, 0.197, 0.065, 0.212);
    }

    const house = p.finish();
    house.name = kind + ' · ' + floors + ' storey';
    cache.set(address, house);
    return house;
  }

  return {
    build,
    dispose() {
      parts.forEach((part) => part.dispose());
      cache.forEach((part) => part.dispose());
      cache.clear();
    },
  };
}
