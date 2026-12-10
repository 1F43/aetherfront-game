// Assemble military buildings, shrines and barrels from simple shapes.

import * as THREE from 'three';
import { batchStaticParts, box, enableShadows, mesh, profile, timber } from './modelGeometry';
import { ballista } from './modelsUnits';
import type { BuildingKind, Team } from '../types';
import type { MaterialBank } from './materials';
import type { CitadelTier } from '../citadel';
import { sweptRoof, wingGeometry } from './architectureForms';
import { paintMaterial } from './paintedMaterial';

export interface BuildingMeshHandle {
  root: THREE.Group;
  turretGroup: THREE.Group | null;
  grindstone: THREE.Object3D | null;
  animatedCrane: THREE.Object3D | null;
  coreCrystal: THREE.Object3D | null;
  progressBarFill: THREE.Mesh | null;
  selectionRing: THREE.Mesh;
  team: Team;
  kind: BuildingKind;
  tier: CitadelTier;
}

export interface ShrineMeshHandle {
  root: THREE.Group;
  banner: THREE.Mesh;
  progressRing: THREE.Mesh;
  team: Team;
}

function pointedArch(
  parent: THREE.Group,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
) {
  return profile(
    parent,
    material,
    [
      [-w / 2, 0],
      [w / 2, 0],
      [w / 2, h * 0.54],
      [w * 0.4, h * 0.74],
      [w * 0.23, h * 0.88],
      [0, h],
      [-w * 0.23, h * 0.88],
      [-w * 0.4, h * 0.74],
      [-w / 2, h * 0.54],
    ],
    0.075,
    x,
    y,
    z,
  );
}

function doorway(
  parent: THREE.Group,
  mats: MaterialBank,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  inset = mats.timber,
) {
  const door = new THREE.Group();
  door.position.set(x, y, z);
  parent.add(door);
  pointedArch(door, mats.limestone, 0, 0, 0, w, h);
  pointedArch(door, inset, 0, 0, 0.041, w * 0.82, h * 0.89);

  return door;
}

function banner(
  parent: THREE.Group,
  mats: MaterialBank,
  team: Team,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
) {
  const flag = new THREE.Group();
  flag.position.set(x, y, z);
  parent.add(flag);
  box(flag, mats.timber, 0, 0.025, 0, w * 1.21, 0.055, 0.09);

  profile(
    flag,
    mats.teamBody[team],
    [
      [-w / 2, 0],
      [w / 2, 0],
      [w / 2, -h * 0.82],
      [0, -h],
      [-w / 2, -h * 0.82],
    ],
    0.042,
    0,
    0,
    0,
  );

  box(flag, mats.gold, 0, -h * 0.43, 0.029, w * 0.32, w * 0.32, 0.025).rotation.z = Math.PI / 4;
  return flag;
}

function gable(
  parent: THREE.Group,
  mats: MaterialBank,
  roof: THREE.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  rise: number,
) {
  const half = w / 2;
  profile(
    parent,
    mats.linen,
    [
      [-half, 0],
      [half, 0],
      [0, rise],
    ],
    d - 0.2,
    x,
    y,
    z,
  );

  mesh(parent, sweptRoof(w + 0.16, d + 0.1, rise + 0.04), roof, x, y + 0.035, z);

  for (const side of [-1, 1])
    for (const end of [-1, 1])
      timber(
        parent,
        mats.timber,
        [x, y + rise, z + (end * (d - 0.15)) / 2],
        [x + side * half, y, z + (end * (d - 0.15)) / 2],
        0.071,
      );
}

function masonry(
  parent: THREE.Group,
  mats: MaterialBank,
  x: number,
  z: number,
  w: number,
  d: number,
  height: number,
  base = 0,
) {
  box(parent, mats.limestone, x, base + height / 2, z, w, height, d);
  box(parent, mats.stone, x, base + 0.082, z, w + 0.15, 0.164, d + 0.15);
  for (const y of [base + 0.33, base + height - 0.085]) {
    box(parent, mats.limestone, x, y, z, w + 0.14, 0.095, d + 0.14);
  }
}

function crenellations(
  parent: THREE.Group,
  mats: MaterialBank,
  x: number,
  z: number,
  y: number,
  size: number,
  count: number,
) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * (size / count);
      box(parent, mats.limestone, x + offset, y, z + (side * size) / 2, 0.37, 0.3, 0.24);
      box(parent, mats.limestone, x + (side * size) / 2, y, z + offset, 0.24, 0.3, 0.37);
    }
  }
}

function countingHouse(root: THREE.Group, mats: MaterialBank, team: Team) {
  masonry(root, mats, 0, -0.04, 1.42, 1.26, 0.28);
  box(root, mats.linen, 0, 0.64, -0.04, 1.34, 0.78, 1.2);
  for (const x of [-0.64, 0.64])
    for (const z of [-0.62, 0.55]) box(root, mats.timber, x, 0.65, z, 0.095, 0.82, 0.095);
  gable(root, mats, mats.clay, 0, 1.04, -0.04, 1.55, 1.47, 0.59);
  doorway(root, mats, -0.3, 0.14, 0.59, 0.48, 0.75);
  box(root, mats.timber, 0.32, 0.65, 0.58, 0.38, 0.33, 0.07);
  box(root, mats.gold, 0.32, 0.65, 0.625, 0.25, 0.2, 0.03);
  box(root, mats.oak, 0.32, 0.46, 0.66, 0.51, 0.07, 0.19);

  const awning = box(root, mats.teamAccent[team], 0.32, 0.85, 0.7, 0.57, 0.054, 0.32);
  awning.rotation.x = 0.18;
  for (const x of [0.11, 0.49]) box(root, mats.timber, x, 0.69, 0.72, 0.037, 0.25, 0.04);
  mesh(root, new THREE.CylinderGeometry(0.052, 0.056, 0.056, 10), mats.gold, 0.38, 0.52, 0.68);
  banner(root, mats, team, -0.56, 1.1, 0.7, 0.2, 0.3);
  mesh(root, new THREE.CylinderGeometry(0.13, 0.17, 0.51, 7), mats.limestone, 0.42, 1.39, -0.31);
}

function hallOfAccounts(root: THREE.Group, mats: MaterialBank, team: Team) {
  masonry(root, mats, -0.34, -0.18, 2.15, 1.93, 0.92);
  box(root, mats.linen, -0.34, 1.4, -0.18, 2.26, 0.99, 2.01);
  box(root, mats.timber, -0.34, 0.97, -0.18, 2.33, 0.13, 2.08);

  for (const side of [-1, 1]) {
    const x = -0.34 + side * 1.09;
    for (const z of [-1.15, 0.79]) box(root, mats.timber, x, 1.46, z, 0.1, 0.96, 0.1);
    for (const z of [-0.62, 0.28])
      box(root, mats.timber, x + side * 0.055, 1.46, z, 0.04, 0.43, 0.33);
    pointedArch(root, mats.timber, -0.34 + side * 0.64, 1.19, 0.843, 0.34, 0.58);
    box(root, mats.gold, -0.34 + side * 0.64, 1.45, 0.9, 0.22, 0.28, 0.025);
    box(root, mats.timber, -0.34 + side * 0.64, 1.45, 0.921, 0.035, 0.3, 0.014);
  }

  gable(root, mats, mats.slate, -0.34, 1.93, -0.18, 2.43, 2.21, 0.86);
  doorway(root, mats, -0.59, 0.1, 0.83, 0.65, 0.86);
  const arcade = mesh(root, wingGeometry('gallery'), mats.arcade, 1.06, 0, 0.06);
  arcade.rotation.y = Math.PI / 2;
  banner(root, mats, team, 0.16, 1.74, 0.88, 0.32, 0.63);
}

function treasury(root: THREE.Group, mats: MaterialBank, team: Team, tier: CitadelTier) {
  if (tier === 1) {
    countingHouse(root, mats, team);
    return null;
  }

  if (tier === 2) {
    hallOfAccounts(root, mats, team);
    return null;
  }
  const hall = new THREE.Group();
  hallOfAccounts(hall, mats, team);
  hall.position.set(-0.6, 0.04, -1.32);
  root.add(hall);

  for (const side of [-1, 1]) {
    masonry(root, mats, side * 2.12, 0.03, 0.36, 3.88, 1.03);
    masonry(root, mats, side * 1.52, 1.9, 1.35, 0.35, 1.11);
    const x = side * 1.05,
      z = 1.85;
    mesh(root, new THREE.CylinderGeometry(0.51, 0.61, 1.62, 12), mats.limestone, x, 0.8, z);
    mesh(root, new THREE.CylinderGeometry(0.58, 0.49, 0.18, 12), mats.stoneDark, x, 1.59, z);
    mesh(root, new THREE.ConeGeometry(0.66, 0.91, 12), mats.slate, x, 2.1, z);
    banner(root, mats, team, x, 1.36, z + 0.5, 0.26, 0.5);
  }

  masonry(root, mats, 0, -2.09, 4.41, 0.35, 0.98);
  box(root, mats.limestone, 0, 1.46, 1.84, 1.72, 0.4, 0.44);
  for (const x of [-0.43, -0.21, 0, 0.21, 0.43])
    box(root, mats.oak, x, 1.13, 1.84, 0.055, 0.38, 0.13);
  box(root, mats.stoneDark, 0, 0.03, 1.74, 1.49, 0.08, 1.22);
  masonry(root, mats, 1.37, -1.32, 1.58, 1.52, 3.26);
  crenellations(root, mats, 1.37, -1.32, 3.35, 1.52, 3);
  for (const y of [1.12, 2.08]) pointedArch(root, mats.timber, 1.37, y, -0.53, 0.26, 0.51);

  const turret = new THREE.Group();
  turret.position.set(1.37, 3.28, -1.32);
  root.add(turret);
  ballista(turret, mats, 0.97);

  return turret;
}

function barracksHall(root: THREE.Group, mats: MaterialBank, team: Team) {
  box(root, mats.linen, -0.82, 1.02, -0.12, 3.11, 1.62, 2.78);
  box(root, mats.limestone, -0.82, 0.35, -0.12, 3.25, 0.3, 2.89);
  const frameW = 1.54;

  for (const front of [-1, 1]) {
    const z = -0.12 + front * 1.408;
    for (const offset of [-frameW, -0.7, 0.7, frameW]) {
      box(root, mats.timber, -0.82 + offset, 1.107, z, 0.138, 1.44, 0.135);
    }
    box(root, mats.timber, -0.82, 1.785, z, 3.24, 0.142, 0.14);
    for (const side of [-1, 1]) {
      timber(root, mats.oak, [-0.82 + side * 0.73, 0.62, z], [-0.82 + side * 1.46, 1.61, z], 0.117);
    }
  }

  for (const x of [-2.38, 0.74]) {
    for (const z of [-1.5, -0.13, 1.27]) box(root, mats.timber, x, 1.113, z, 0.147, 1.42, 0.131);
    timber(root, mats.oak, [x, 0.55, 1.24], [x, 1.72, -0.08], 0.116);
    timber(root, mats.oak, [x, 1.72, -0.14], [x, 0.55, -1.5], 0.116);
  }

  gable(root, mats, mats.slate, -0.82, 1.82, -0.12, 3.57, 3.16, 1.01);
  doorway(root, mats, -0.82, 0.26, 1.36, 1.15, 1.47);

  for (const x of [-1.94, 0.3]) {
    pointedArch(root, mats.timber, x, 0.77, 1.329, 0.46, 0.7);
    box(root, mats.gold, x, 1.07, 1.38, 0.29, 0.32, 0.035);
    box(root, mats.oak, x, 1.07, 1.41, 0.039, 0.37, 0.02);
    box(root, mats.stone, x, 0.76, 1.38, 0.53, 0.065, 0.16);
  }

  banner(root, mats, team, -0.82, 2.51, 1.372, 0.54, 0.69);
}

function barracks(root: THREE.Group, mats: MaterialBank, team: Team) {
  box(root, mats.stone, 0, 0.082, 0, 5.49, 0.164, 3.53);
  barracksHall(root, mats, team);

  box(root, mats.limestone, 1.8, 0.78, -0.72, 1.15, 1.12, 1.15);
  pointedArch(root, mats.lavaGlow, 1.8, 0.3, -0.118, 0.71, 0.71);
  box(root, mats.stoneDark, 1.8, 1.37, -0.72, 1.29, 0.18, 1.29);
  box(root, mats.limestone, 1.8, 1.88, -0.8, 0.61, 1.0, 0.66);
  box(root, mats.stoneDark, 1.8, 2.38, -0.8, 0.77, 0.16, 0.81);
  box(root, mats.timber, 1.98, 0.39, 0.87, 0.5, 0.48, 0.53);
  box(root, mats.steelDark, 1.98, 0.672, 0.87, 0.54, 0.17, 0.28);

  mesh(
    root,
    new THREE.ConeGeometry(0.135, 0.29, 4),
    mats.steelLight,
    2.32,
    0.687,
    0.87,
  ).rotation.z = -Math.PI / 2;

  box(root, mats.timber, 1.12, 0.49, 1.01, 0.3, 0.479, 0.35);

  const grindstone = new THREE.Group();
  grindstone.position.set(1.12, 0.77, 1.01);
  root.add(grindstone);
  mesh(
    grindstone,
    new THREE.CylinderGeometry(0.27, 0.27, 0.145, 12),
    mats.limestone,
    0,
    0,
    0,
  ).rotation.z = Math.PI / 2;

  box(grindstone, mats.oak, 0.09, 0, 0, 0.067, 0.115, 0.1);
  return grindstone;
}

function foundryHearth(root: THREE.Group, mats: MaterialBank) {
  masonry(root, mats, -1.81, -0.36, 1.52, 2.22, 1.63, 0.24);
  box(root, mats.limestone, -1.81, 1.97, -0.36, 1.69, 0.24, 2.38);
  doorway(root, mats, -1.81, 0.27, 0.785, 1.12, 1.29, mats.lavaGlow);
  box(root, mats.limestone, -1.86, 2.25, -0.85, 0.87, 0.61, 0.89);
  box(root, mats.stoneDark, -1.86, 2.57, -0.85, 1.03, 0.16, 1.01);
  box(root, mats.steelDark, -1.86, 2.66, -0.85, 0.65, 0.04, 0.63);
}

function foundry(root: THREE.Group, mats: MaterialBank, team: Team) {
  box(root, mats.stone, 0, 0.1, 0, 5.58, 0.2, 3.66);
  foundryHearth(root, mats);

  for (const x of [-0.33, 2.48]) {
    for (const z of [-1.39, 1.13]) {
      box(root, mats.limestone, x, 0.36, z, 0.42, 0.24, 0.41);
      box(root, mats.timber, x, 1.44, z, 0.23, 2.22, 0.23);
      timber(root, mats.oak, [x, 1.79, z], [x, 2.55, z * 0.55], 0.145);
      const inward = x < 0 ? 1 : -1;
      timber(root, mats.oak, [x, 1.85, z], [x + inward * 0.65, 2.55, z], 0.152);
      box(root, mats.steelDark, x, 2.375, z, 0.255, 0.112, 0.246);
    }

    box(root, mats.timber, x, 2.57, -0.13, 0.3, 0.235, 2.78);
  }

  for (const z of [-1.39, 1.13]) box(root, mats.timber, 1.08, 2.59, z, 3.13, 0.26, 0.225);
  box(root, mats.oak, 1.08, 2.61, -0.12, 3.1, 0.249, 0.34);
  banner(root, mats, team, 2.48, 2.4, 1.275, 0.42, 0.88);

  for (const side of [-1, 1]) {
    box(root, mats.timber, 1.25, 0.37, side * 0.614, 2.21, 0.14, 0.22);
    for (const x of [0.46, 1.82]) box(root, mats.oak, x, 0.42, side * 0.614, 0.134, 0.19, 0.255);
  }

  mesh(root, new THREE.TorusGeometry(0.41, 0.055, 7, 14), mats.oak, -0.59, 0.72, 1.49).rotation.y =
    0.22;
  box(root, mats.oak, -0.59, 0.72, 1.49, 0.081, 0.77, 0.084).rotation.z = -0.26;

  const crane = new THREE.Group();
  crane.position.set(1, 2.55, -0.12);
  root.add(crane);
  mesh(
    crane,
    new THREE.CylinderGeometry(0.205, 0.205, 0.42, 10),
    mats.oak,
    0,
    -0.12,
    0,
  ).rotation.x = Math.PI / 2;

  box(crane, mats.linen, 0.044, -0.584, 0, 0.03, 0.842, 0.031);
  mesh(
    crane,
    new THREE.TorusGeometry(0.127, 0.036, 7, 12, Math.PI * 1.41),
    mats.steelDark,
    0.046,
    -1.062,
    0,
  ).rotation.z = -0.27;

  return crane;
}

function mageSpire(root: THREE.Group, mats: MaterialBank, team: Team) {
  mesh(root, new THREE.CylinderGeometry(1.49, 1.61, 0.27, 8), mats.stoneDark, 0, 0.135, 0);
  mesh(root, new THREE.CylinderGeometry(1.01, 1.21, 2.48, 8), mats.limestone, 0, 1.49, 0);

  for (const [y, r] of [
    [0.48, 1.21],
    [1.2, 1.19],
    [2.44, 1.05],
    [2.72, 1.17],
  ]) {
    mesh(root, new THREE.CylinderGeometry(r, r, 0.158, 8), mats.stoneDark, 0, y, 0);
  }

  for (let i = 0; i < 4; i++) {
    const face = new THREE.Group();
    face.rotation.y = (i * Math.PI) / 2;
    root.add(face);
    doorway(face, mats, 0, 1.28, 1.093, 0.57, 1.12, mats.teamGlow[team]);
  }

  mesh(root, new THREE.CylinderGeometry(0.82, 1.25, 0.39, 8), mats.limestone, 0, 2.89, 0);

  for (let i = 0; i < 4; i++) {
    const theta = (i * Math.PI) / 2 + Math.PI / 4;
    const x = Math.sin(theta);
    const z = Math.cos(theta);
    box(root, mats.limestone, x * 0.83, 3.14, z * 0.83, 0.285, 0.49, 0.285);
    mesh(root, new THREE.ConeGeometry(0.234, 0.9, 5), mats.slate, x * 0.83, 3.73, z * 0.83);
    mesh(root, new THREE.OctahedronGeometry(0.083), mats.gold, x * 0.83, 4.18, z * 0.83);
  }

  mesh(root, new THREE.CylinderGeometry(0.4, 0.61, 0.15, 8), mats.gold, 0, 3.096, 0);
  const crystal = mesh(root, new THREE.OctahedronGeometry(0.408), mats.teamGlow[team], 0, 3.72, 0);
  crystal.scale.y = 1.8;
  return crystal;
}

function chapel(root: THREE.Group, mats: MaterialBank, team: Team) {
  box(root, mats.stone, 0, 0.09, 0, 3.36, 0.18, 3.68);
  box(root, mats.limestone, 0, 0.14, 1.47, 1.29, 0.28, 0.52);
  box(root, mats.limestone, 0, 0.07, 1.72, 1.46, 0.14, 0.32);
  masonry(root, mats, 0, -0.28, 2.58, 2.78, 1.61, 0.23);
  gable(root, mats, mats.slate, 0, 1.84, -0.28, 2.87, 3.04, 1.02);
  const entry = doorway(root, mats, 0, 0.25, 1.141, 1.12, 1.43);
  box(entry, mats.gold, -0.067, 0.51, 0.112, 0.043, 0.073, 0.052);
  box(entry, mats.gold, 0.067, 0.51, 0.112, 0.043, 0.073, 0.052);

  const rose = mesh(
    root,
    new THREE.CylinderGeometry(0.281, 0.281, 0.08, 12),
    mats.gold,
    0,
    2.142,
    1.156,
  );

  rose.rotation.x = Math.PI / 2;
  mesh(
    root,
    new THREE.CylinderGeometry(0.215, 0.215, 0.086, 12),
    mats.teamGlow[team],
    0,
    2.142,
    1.193,
  ).rotation.x = Math.PI / 2;

  box(root, mats.gold, 0, 2.142, 1.244, 0.058, 0.41, 0.02);
  box(root, mats.gold, 0, 2.142, 1.244, 0.41, 0.058, 0.02);

  for (const side of [-1, 1]) {
    for (const z of [-0.08, 0.697]) {
      const window = doorway(root, mats, side * 1.323, 0.7, z, 0.47, 0.87, mats.teamGlow.neutral);
      window.rotation.y = (side * Math.PI) / 2;
    }
    box(root, mats.limestone, side * 1.365, 0.727, 0.317, 0.22, 1.07, 0.22);
  }

  masonry(root, mats, -0.58, -1.13, 1.13, 1.1, 2.47, 0.21);
  box(root, mats.limestone, -0.58, 2.68, -1.13, 1.3, 0.15, 1.28);
  box(root, mats.limestone, -0.58, 3.39, -1.13, 1.31, 0.16, 1.29);

  for (const x of [-1.05, -0.11]) {
    for (const z of [-1.6, -0.66]) box(root, mats.limestone, x, 3.025, z, 0.21, 0.68, 0.21);
  }

  mesh(root, new THREE.CylinderGeometry(0.11, 0.235, 0.35, 10), mats.gold, -0.58, 3.06, -1.13);
  mesh(root, new THREE.SphereGeometry(0.059, 8, 6), mats.gold, -0.58, 2.858, -1.13);
  mesh(root, new THREE.ConeGeometry(0.987, 1.14, 4), mats.slate, -0.58, 3.99, -1.13).rotation.y =
    Math.PI / 4;
  box(root, mats.gold, -0.58, 4.73, -1.13, 0.079, 0.46, 0.075);
  box(root, mats.gold, -0.58, 4.78, -1.13, 0.337, 0.067, 0.07);
  banner(root, mats, team, 1.08, 1.61, 1.2, 0.35, 0.66);
}

function watchtower(root: THREE.Group, mats: MaterialBank, team: Team) {
  mesh(root, new THREE.CylinderGeometry(0.9, 0.99, 0.26, 8), mats.stoneDark, 0, 0.13, 0);
  mesh(root, new THREE.CylinderGeometry(0.74, 0.85, 1.11, 8), mats.limestone, 0, 0.803, 0);
  const door = doorway(root, mats, 0, 0.21, 0.842, 0.59, 0.89);
  box(door, mats.steelDark, 0, 0.27, 0.1, 0.445, 0.058, 0.053);
  mesh(root, new THREE.CylinderGeometry(0.91, 0.73, 0.2, 8), mats.limestone, 0, 1.39, 0);

  for (let i = 0; i < 8; i++) {
    const theta = (i * Math.PI) / 4;
    const merlon = box(
      root,
      mats.limestone,
      Math.sin(theta) * 0.745,
      1.58,
      Math.cos(theta) * 0.745,
      0.255,
      0.288,
      0.221,
    );

    merlon.rotation.y = theta;
  }

  banner(root, mats, team, 0.79, 1.12, 0, 0.375, 0.74).rotation.y = Math.PI / 2;
  banner(root, mats, team, -0.79, 1.12, 0, 0.375, 0.74).rotation.y = -Math.PI / 2;
  const turret = new THREE.Group();
  turret.position.y = 1.51;
  root.add(turret);
  ballista(turret, mats, 0.93);

  return turret;
}

export function createBuildingMesh(
  kind: BuildingKind,
  team: Team,
  mats: MaterialBank,
  tier: CitadelTier = 1,
): BuildingMeshHandle {
  const root = new THREE.Group();
  let turretGroup: THREE.Group | null = null;
  let grindstone: THREE.Object3D | null = null;
  let animatedCrane: THREE.Object3D | null = null;
  let coreCrystal: THREE.Object3D | null = null;
  let progressBarFill: THREE.Mesh | null = null;

  switch (kind) {
    case 'fort':
      turretGroup = treasury(root, mats, team, tier);
      break;
    case 'robot_factory':
      grindstone = barracks(root, mats, team);
      break;
    case 'vehicle_factory':
      animatedCrane = foundry(root, mats, team);
      break;
    case 'mage_tower':
      coreCrystal = mageSpire(root, mats, team);
      break;
    case 'temple':
      chapel(root, mats, team);
      break;
    case 'turret':
      turretGroup = watchtower(root, mats, team);
      break;
  }

  if (kind === 'robot_factory' || kind === 'vehicle_factory') {
    progressBarFill = mesh(
      root,
      new THREE.CylinderGeometry(0.064, 0.064, 2.49, 8),
      mats.teamGlow.neutral,
      0,
      0.358,
      1.88,
    );

    progressBarFill.rotation.z = Math.PI / 2;
    progressBarFill.visible = false;
  }

  const ringRadius = kind === 'fort' ? tier * 1.14 : kind === 'turret' ? 1.25 : 3.1;
  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(ringRadius * 0.9, ringRadius, 36),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );

  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.08;
  selectionRing.visible = false;
  selectionRing.userData.ownsMaterial = true;

  const animated = new Set<THREE.Object3D>();

  for (const part of [turretGroup, grindstone, animatedCrane, coreCrystal, progressBarFill]) {
    if (!part) continue;
    animated.add(part);
    if (part instanceof THREE.Group) batchStaticParts(part, new Set());
  }

  batchStaticParts(root, animated);
  enableShadows(root);
  root.add(selectionRing);
  return {
    root,
    turretGroup,
    grindstone,
    animatedCrane,
    coreCrystal,
    progressBarFill,
    selectionRing,
    team,
    kind,
    tier,
  };
}

export function createShrineMesh(team: Team, mats: MaterialBank): ShrineMeshHandle {
  const root = new THREE.Group();
  mesh(root, new THREE.CylinderGeometry(0.34, 0.41, 0.18, 8), mats.stoneDark, 0, 0.055, 0);
  mesh(root, new THREE.CylinderGeometry(0.25, 0.3, 0.13, 8), mats.stone, 0, 0.2, 0);

  for (let n = 0; n < 4; n++) {
    const angle = 0.4 + n * 1.49;
    const sett = mesh(
      root,
      new THREE.CylinderGeometry(0.13, 0.16, 0.084, 6),
      mats.stone,
      Math.cos(angle) * 0.39,
      0.018,
      Math.sin(angle) * 0.39,
    );

    sett.scale.x = 1.4;
    sett.rotation.y = angle;
  }

  mesh(root, new THREE.CylinderGeometry(0.052, 0.079, 2.83, 8), mats.timber, 0, 1.29, 0);
  mesh(root, new THREE.CylinderGeometry(0.083, 0.093, 0.31, 8), mats.steelDark, 0, 0.1, 0);
  mesh(root, new THREE.CylinderGeometry(0.08, 0.063, 0.12, 8), mats.gold, 0, 2.64, 0);
  mesh(root, new THREE.SphereGeometry(0.094, 8, 6), mats.gold, 0, 2.77, 0);

  for (const y of [2.56, 1.9]) {
    const tie = mesh(root, new THREE.TorusGeometry(0.075, 0.018, 5, 10), mats.linen, 0, y, 0);
    tie.rotation.x = Math.PI / 2;
  }

  const bannerGeo = new THREE.PlaneGeometry(1.26, 0.72, 36, 22);
  bannerGeo.translate(0.69, 0, 0);
  const bannerMat = paintMaterial(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      side: THREE.DoubleSide,
    }),
    'cloth',
  );

  const cloth = bannerGeo.attributes.position;
  const compileCloth = bannerMat.onBeforeCompile;
  const clothKey = bannerMat.customProgramCacheKey();
  bannerMat.onBeforeCompile = (shader, renderer) => {
    compileCloth.call(bannerMat, shader, renderer);
    shader.uniforms.bannerInk = { value: mats.teamBody[team].color };
    shader.fragmentShader =
      'uniform vec3 bannerInk;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        'diffuseColor.rgb *= mix(bannerInk*.86 + vec3(.026,.021,.014), vColor.rgb, smoothstep(.015,.23,vColor.r));',
      );
  };

  bannerMat.customProgramCacheKey = () => clothKey + '/heraldry';
  const thread = new THREE.Color(0);
  const trim = new THREE.Color('#e6bc71');
  const colors = new Float32Array(cloth.count * 3);

  for (let i = 0; i < cloth.count; i++) {
    const x = cloth.getX(i);
    const y = cloth.getY(i);
    cloth.setX(i, x - Math.pow((x - 0.06) / 1.26, 4) * Math.max(0, 0.41 - Math.abs(y) * 1.12));
    cloth.setY(i, y * (1 - x * 0.11) - x * 0.09);
    cloth.setZ(i, Math.sin(x * 6.9 + y * 0.92) * x * 0.13);
    const dx = Math.abs(x - 0.47);

    const emblem =
      team === 'blue'
        ? Math.abs(dx + Math.abs(y) * 0.8 - 0.14) < 0.034
        : team === 'red'
          ? dx < 0.19 && Math.abs(y - 0.1 + dx * 0.9) < 0.049
          : (dx < 0.022 && Math.abs(y) < 0.21) ||
            (dx < 0.12 && Math.abs(Math.abs(y) - dx * 0.91 - 0.04) < 0.033);

    const stitchedEdge = Math.abs(y) > 0.304 || x > 1.26;
    (emblem || stitchedEdge ? trim : thread).toArray(colors, i * 3);
  }

  bannerGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  bannerGeo.computeVertexNormals();
  const banner = new THREE.Mesh(bannerGeo, bannerMat);
  banner.castShadow = false;
  banner.position.set(0, 2.24, 0);

  const progressRing = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 1.16, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );

  progressRing.rotation.x = -Math.PI / 2;
  progressRing.position.y = 0.07;
  progressRing.visible = false;
  banner.userData.ownsMaterial = true;
  progressRing.userData.ownsMaterial = true;

  root.add(banner);
  batchStaticParts(root, new Set([banner]));
  enableShadows(root);
  root.add(progressRing);

  return {
    root,
    banner,
    progressRing,
    team,
  };
}

export function createBarrelMesh(mats: MaterialBank): THREE.Group {
  const g = new THREE.Group();
  const outline = [
    [0.33, 0],
    [0.38, 0.17],
    [0.42, 0.47],
    [0.38, 0.78],
    [0.33, 0.94],
  ].map(([radius, y]) => new THREE.Vector2(radius, y));

  mesh(g, new THREE.LatheGeometry(outline, 12), mats.barrelRed, 0, 0, 0);
  mesh(g, new THREE.CylinderGeometry(0.33, 0.33, 0.06, 12), mats.timber, 0, 0.925, 0);

  for (const y of [0.17, 0.77]) {
    const hoop = mesh(g, new THREE.TorusGeometry(0.375, 0.031, 6, 12), mats.steelDark, 0, y, 0);
    hoop.rotation.x = -Math.PI / 2;
  }

  enableShadows(g);
  return g;
}
