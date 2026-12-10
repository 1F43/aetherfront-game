// Fit weapons and crew to siege engines and build the models used for squads.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { batchStaticParts, box, enableShadows, mesh, profile, timber } from './modelGeometry';
import { ORDER_COLORS, orderMarkerScale, UNIT_STATS } from '../constants';
import type { Team, UnitKind } from '../types';
import type { MaterialBank } from './materials';
import { makeFigure } from './figures';

export interface UnitMeshHandle {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  turretGroup: THREE.Group;
  beaconGroup: THREE.Group;
  selectionRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  figure?: ReturnType<typeof makeFigure>;
  throwingArm?: THREE.Object3D;
  operator?: THREE.Object3D;
  team: Team;
  kind: UnitKind;
}

function wagon(
  parent: THREE.Group,
  mats: MaterialBank,
  width: number,
  length: number,
  radius: number,
  axles: number[],
) {
  for (const z of axles) {
    box(parent, mats.timber, 0, radius, z, width + 0.38, 0.145, 0.161);

    for (const side of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.position.set(side * (width / 2 + 0.137), radius + 0.025, z);
      wheel.rotation.y = Math.PI / 2;
      parent.add(wheel);

      mesh(
        wheel,
        new THREE.TorusGeometry(radius * 0.88, radius * 0.126, 7, 14),
        mats.steelDark,
        0,
        0,
        0,
      );

      mesh(wheel, new THREE.TorusGeometry(radius * 0.76, radius * 0.133, 7, 14), mats.oak, 0, 0, 0);

      for (let spoke = 0; spoke < 4; spoke++) {
        box(wheel, mats.oak, 0, 0, 0, radius * 0.17, radius * 1.61, 0.099).rotation.z =
          (spoke * Math.PI) / 4;
      }

      mesh(
        wheel,
        new THREE.CylinderGeometry(radius * 0.29, radius * 0.29, 0.19, 8),
        mats.steelLight,
        0,
        0,
        0,
      ).rotation.x = Math.PI / 2;
    }
  }

  const deckY = radius + 0.18;

  for (const side of [-1, 1]) {
    box(parent, mats.timber, side * width * 0.36, deckY - 0.066, 0, 0.16, 0.18, length);
  }

  for (let plank = -2; plank <= 2; plank++) {
    const board = new RoundedBoxGeometry(width / 5 - 0.019, 0.105, length, 1, 0.022);
    mesh(parent, board, mats.oak, (plank * width) / 5, deckY + 0.049, 0);
  }

  return deckY + 0.102;
}

export function ballista(parent: THREE.Group, mats: MaterialBank, size: number) {
  const frame = new THREE.Group();
  frame.scale.setScalar(size);
  parent.add(frame);
  box(frame, mats.timber, 0, 0.15, 0, 0.37, 0.29, 0.42);
  box(frame, mats.oak, 0, 0.33, 0.11, 0.19, 0.132, 1.17);

  for (const side of [-1, 1]) {
    timber(frame, mats.oak, [0, 0.36, 0.41], [side * 0.43, 0.355, 0.43], 0.11);
    timber(frame, mats.oak, [side * 0.43, 0.355, 0.43], [side * 0.69, 0.35, 0.147], 0.087);
    timber(frame, mats.linen, [side * 0.69, 0.35, 0.147], [0, 0.385, -0.284], 0.023);
    box(frame, mats.steelDark, side * 0.15, 0.367, 0.409, 0.095, 0.137, 0.154);
  }

  timber(frame, mats.timber, [0, 0.413, -0.375], [0, 0.413, 0.74], 0.044);
  mesh(frame, new THREE.ConeGeometry(0.068, 0.22, 4), mats.steelLight, 0, 0.413, 0.81).rotation.x =
    Math.PI / 2;
  return frame;
}

function crewStation(
  aim: THREE.Group,
  mats: MaterialBank,
  team: Team,
  x: number,
  z: number,
  yaw: number,
  seated = false,
) {
  const station = new THREE.Group();
  station.position.set(x, 0, z);
  station.rotation.y = yaw;
  aim.add(station);
  const seatHeight = 0.15;
  box(station, mats.oak, 0, 0.012, 0.014, 0.23, 0.046, 0.23);
  if (seated) box(station, mats.timber, 0, seatHeight - 0.03, -0.022, 0.19, 0.06, 0.13);

  const gripY = seated ? 0.25 : 0.31;
  timber(station, mats.timber, [0, 0.02, 0.15], [0, gripY, 0.14], 0.034);
  timber(station, mats.steelDark, [-0.085, gripY, 0.14], [0.085, gripY, 0.14], 0.025);
  if (team === 'neutral') return;
  const figure = makeFigure('crew', team, mats);
  figure.root.position.y = seated ? -0.06 : 0.032;

  for (const side of [-1, 1]) {
    figure.root.getObjectByName('arm' + side)!.rotation.x = -0.81;
    figure.root.getObjectByName('elbow' + side)!.rotation.x = -0.39;
    if (seated) {
      figure.root.getObjectByName('leg' + side)!.rotation.x = -1.4;
      figure.root.getObjectByName('knee' + side)!.rotation.x = 1.35;
    }
  }

  figure.root.name = 'operator';
  station.add(figure.root);
}

function siegeRig(
  kind: UnitKind,
  team: Team,
  mats: MaterialBank,
  body: THREE.Group,
  aim: THREE.Group,
) {
  const cloth = mats.teamBody[team];
  const { oak, steelDark, timber: darkWood, gold, linen } = mats;

  switch (kind) {
    case 'jeep': {
      aim.position.y = wagon(body, mats, 0.87, 1.38, 0.29, [-0.47, 0.44]);
      box(body, darkWood, 0, 0.675, -0.44, 0.76, 0.208, 0.32);

      for (const side of [-1, 1]) {
        box(body, cloth, side * 0.45, 0.607, -0.12, 0.067, 0.217, 0.78);
        timber(body, oak, [side * 0.26, 0.39, 0.55], [side * 0.21, 0.36, 1.03], 0.087);
      }

      ballista(aim, mats, 0.67);
      crewStation(aim, mats, team, 0, -0.49, 0, true);
      return 1.54;
    }

    case 'light_tank': {
      aim.position.y = wagon(body, mats, 1.17, 1.47, 0.35, [-0.5, 0.48]);

      for (const side of [-1, 1]) {
        const screen = box(body, darkWood, side * 0.52, 0.91, 0.22, 0.112, 0.58, 0.94);
        screen.rotation.z = side * -0.25;
        box(screen, cloth, side * 0.059, 0.038, -0.09, 0.035, 0.31, 0.37);
        box(screen, steelDark, side * 0.067, 0.251, 0, 0.043, 0.1, 0.96);
      }

      ballista(aim, mats, 0.96);
      crewStation(aim, mats, team, 0.11, -0.58, -0.2);
      return 1.75;
    }

    case 'med_tank': {
      aim.position.y = wagon(body, mats, 1.32, 1.76, 0.37, [-0.64, 0.63]);

      for (const side of [-1, 1]) {
        timber(aim, oak, [side * 0.42, 0.03, -0.57], [side * 0.29, 0.46, -0.13], 0.16);
        timber(aim, darkWood, [side * 0.42, 0.03, 0.5], [side * 0.29, 0.46, -0.13], 0.16);
        box(body, cloth, side * 0.65, 0.66, 0, 0.078, 0.32, 1.05);
      }

      box(aim, steelDark, 0, 0.43, -0.13, 0.81, 0.13, 0.16);
      const arm = new THREE.Group();
      arm.name = 'throwing arm';
      arm.position.set(0, 0.43, -0.13);
      aim.add(arm);
      const scoop = [0, 0.6, -0.58] as const;
      timber(arm, oak, [0, -0.19, 0.62], [...scoop], 0.142);
      mesh(arm, new THREE.CylinderGeometry(0.217, 0.14, 0.132, 9), steelDark, ...scoop);
      mesh(arm, new THREE.IcosahedronGeometry(0.177), mats.stone, 0, 0.682, -0.58);
      crewStation(aim, mats, team, 0.52, -0.36, -0.94);

      return 2.06;
    }

    case 'heavy_tank': {
      const floor = wagon(body, mats, 1.52, 1.95, 0.405, [-0.76, 0.69]);

      for (const side of [-1, 1]) {
        for (let board = -2; board <= 2; board++) {
          box(body, darkWood, side * 0.725, floor + 0.35, board * 0.367, 0.165, 0.76, 0.348);
        }
        box(body, steelDark, side * 0.818, floor + 0.135, 0, 0.05, 0.094, 1.82);
        box(body, steelDark, side * 0.818, floor + 0.65, 0, 0.05, 0.094, 1.82);
        box(body, cloth, side * 0.854, floor + 0.4, -0.15, 0.041, 0.424, 0.61);
      }

      box(body, oak, 0, floor + 0.7, 0, 1.58, 0.14, 1.86);
      profile(
        body,
        darkWood,
        [
          [-0.72, 0],
          [0.72, 0],
          [0.72, 0.68],
          [0.46, 0.68],
          [0.46, 0.41],
          [-0.46, 0.41],
          [-0.46, 0.68],
          [-0.72, 0.68],
        ],
        0.167,
        0,
        floor,
        0.836,
      );

      aim.position.y = floor + 0.778;
      for (const side of [-1, 1]) ballista(aim, mats, 0.74).position.x = side * 0.34;
      crewStation(aim, mats, team, 0, -0.58, 0);
      return 2.38;
    }

    case 'mml': {
      aim.position.y = wagon(body, mats, 1.28, 1.84, 0.355, [-0.66, 0.61]);

      for (const side of [-1, 1]) {
        timber(aim, darkWood, [side * 0.53, 0.01, 0.66], [side * 0.36, 1.37, -0.24], 0.132);
        timber(aim, oak, [side * 0.53, 0.01, -0.86], [side * 0.36, 1.37, -0.24], 0.152);
        box(aim, cloth, side * 0.525, 0.36, -0.33, 0.064, 0.61, 0.31);
      }

      box(aim, steelDark, 0, 1.326, -0.24, 0.91, 0.132, 0.15);
      const arm = new THREE.Group();
      arm.name = 'throwing arm';
      arm.position.set(0, 1.326, -0.24);
      aim.add(arm);
      timber(arm, oak, [0, -0.446, -0.54], [0, 0.594, 0.86], 0.16);
      box(arm, steelDark, 0, -0.61, -0.528, 0.46, 0.325, 0.347);
      box(arm, gold, 0, -0.582, -0.712, 0.47, 0.091, 0.039);
      timber(arm, linen, [0, 0.594, 0.86], [0, -0.576, 1.16], 0.025);
      mesh(arm, new THREE.IcosahedronGeometry(0.144), mats.stone, 0, -0.576, 1.16);
      crewStation(aim, mats, team, 0.57, 0.19, -1.3);

      return 3.05;
    }
  }

  return 1.9;
}

export function createUnitMesh(kind: UnitKind, team: Team, mats: MaterialBank): UnitMeshHandle {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const turretGroup = new THREE.Group();
  const beaconGroup = new THREE.Group();
  const { isVehicle } = UNIT_STATS[kind];

  const figure = isVehicle
    ? undefined
    : makeFigure(
        kind,
        team,
        mats,
        ['grunt', 'tough', 'pyro', 'sniper', 'laser', 'priest'].indexOf(kind),
      );

  if (isVehicle) {
    const beaconMount = new THREE.Group();
    beaconMount.position.y = siegeRig(kind, team, mats, bodyGroup, turretGroup);
    beaconMount.add(beaconGroup);
    root.add(beaconMount);

    mesh(
      beaconGroup,
      new THREE.TorusGeometry(0.36, 0.047, 7, 16),
      mats.teamGlow.neutral,
      0,
      0,
      0,
    ).rotation.x = Math.PI / 2;

    mesh(beaconGroup, new THREE.OctahedronGeometry(0.18), mats.gold, 0, 0.27, 0);
    beaconGroup.visible = team === 'neutral';
  } else if (figure) {
    bodyGroup.add(figure.root);
  }

  const markerScale = orderMarkerScale(kind);
  const radius = (isVehicle ? 1.25 : 0.37) * markerScale;
  const thickness = (isVehicle ? 0.1 : 0.032) * markerScale;
  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(radius - thickness, radius, 28),
    new THREE.MeshBasicMaterial({
      color: ORDER_COLORS.move,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    }),
  );

  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.06 * markerScale;
  selectionRing.visible = false;
  selectionRing.userData.ownsMaterial = true;

  if (isVehicle) batchStaticParts(bodyGroup, new Set());
  const throwingArm = turretGroup.getObjectByName('throwing arm');
  const operator = turretGroup.getObjectByName('operator')?.getObjectByName('torso');
  batchStaticParts(turretGroup, new Set(throwingArm ? [throwingArm] : []));
  enableShadows(bodyGroup);
  enableShadows(turretGroup);
  root.add(selectionRing, bodyGroup, turretGroup);

  return {
    root,
    bodyGroup,
    turretGroup,
    beaconGroup,
    selectionRing,
    figure,
    throwingArm,
    operator,
    team,
    kind,
  };
}
