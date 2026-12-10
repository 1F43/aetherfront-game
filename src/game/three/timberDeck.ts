// Fit the planks and supports to the curve of a wooden bridge.

import * as THREE from 'three';
import type { ArchitecturePaint } from './architecturePaint';
import { stoneBridge } from './stoneBridge';
import type { LevelData } from '../types';
import { bridgeDesignFor, builtStone, regionalBridges } from '../bridgeDesigns';
import { paintMaterial } from './paintedMaterial';
import { bridgeProfile } from './bridgeProfile';
import { roadRadiusAt, type RoadApproach } from './roadSurface';
import { WORLD_UNITS_PER_TILE } from '../constants';
import { bridgeIsHorizontal } from '../navigation';
import { woodenBridge } from './woodenBridge';
import { regionFor } from '../generateRealm';
import { snowMaterial } from './structureSnow';
import { applyBridgeWear } from './bridgeWear';
import { terrainPigments } from './paintedGround';

type Ground = (x: number, z: number) => number;

export function timberDeck(
  level: LevelData,
  cells: number[],
  axes: Map<number, boolean>,
  ground: Ground,
  architecture?: ArchitecturePaint,
  axis?: boolean,
  roadApproach?: RoadApproach,
) {
  const group = new THREE.Group();
  const pending = new Set(cells);
  const region = regionFor(level) ?? 'forest';
  const winter = region === 'winter';
  const heights = new Map<number, Ground[]>();
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true });
  if (architecture) architecture.apply(stone, 'bridgeStone');
  else paintMaterial(stone, 'stone');

  const wood = paintMaterial(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
    'wood',
  );
  applyBridgeWear(stone, terrainPigments[region].road, false);
  applyBridgeWear(wood, terrainPigments[region].road, true);

  const direction = (i: number) => axis ?? bridgeIsHorizontal(level, axes, i);
  const regional = bridgeDesignFor(level.name);
  const originalAxes = new Map(level.bridgeDirections);

  const designAt = (i: number) => {
    const saved = level.bridgeStyles?.[i];
    if (originalAxes.has(i) && originalAxes.get(i) !== direction(i)) return builtStone;
    if (regional && (saved || originalAxes.has(i))) return regional;
    return saved === 'plank'
      ? regionalBridges['Alderwood Vale']
      : saved === 'trestle'
        ? regionalBridges['Mistfall Reach']
        : builtStone;
  };

  for (const cell of cells) {
    if (!pending.has(cell)) continue;
    const horizontal = direction(cell),
      design = designAt(cell);
    const step = horizontal ? 1 : level.width;

    const sameLine = (i: number) =>
      i >= 0 &&
      i < level.tiles.length &&
      (!horizontal || Math.floor(i / level.width) === Math.floor(cell / level.width));

    const matches = (i: number) =>
      pending.has(i) && sameLine(i) && direction(i) === horizontal && designAt(i) === design;
    let first = cell,
      last = cell;
    while (matches(first - step)) first -= step;
    while (matches(last + step)) last += step;
    for (let i = first; i <= last; i += step) pending.delete(i);

    const cross = horizontal
      ? 2 * Math.floor(first / level.width) + 1
      : 2 * (first % level.width) + 1;
    const coordinate = (i: number) =>
      2 * (horizontal ? i % level.width : Math.floor(i / level.width));
    const bankHeight = (at: number, side: number) =>
      horizontal ? ground(at, cross + side) : ground(cross - side, at);

    function bankFrom(cell: number, sign: number) {
      let edgeCell = cell;
      let bank = cell + sign * step;

      // A demolished section still belongs to the same bank-to-bank curve.
      while (
        sameLine(bank) &&
        (level.tiles[bank] === 'water' ||
          (level.tiles[bank] === 'bridge' &&
            (axes.get(bank) ?? direction(bank)) === horizontal &&
            designAt(bank) === design))
      ) {
        edgeCell = bank;
        bank += sign * step;
      }

      const edge = coordinate(edgeCell) + (sign > 0 ? 2 : 0);
      const dry = (id: number) =>
        sameLine(id) && ['road', 'lane', 'ground'].includes(level.tiles[id]);
      const roadHalfWidth = WORLD_UNITS_PER_TILE * roadRadiusAt(level, dry(bank) ? bank : edgeCell);
      if (!dry(bank)) return { edge, reach: 0, turn: 0, roadHalfWidth };
      const next = bank + sign * step;
      const continues =
        dry(next) && (level.tiles[bank] === 'ground' || level.tiles[next] === level.tiles[bank]);

      const onRoad = (i: number) =>
        i >= 0 &&
        i < level.tiles.length &&
        (horizontal || Math.floor(i / level.width) === Math.floor(bank / level.width)) &&
        ['road', 'lane'].includes(level.tiles[i]);

      const side = horizontal ? level.width : -1;
      const turn = continues
        ? 0
        : 0.26 * (Number(onRoad(bank + side)) - Number(onRoad(bank - side)));
      const approach =
        roadApproach && (level.tiles[bank] === 'road' || level.tiles[bank] === 'lane')
          ? (at: number) => roadApproach(bank, horizontal, at, cross)
          : undefined;

      return { edge, reach: continues ? 3.05 : 1.75, turn, roadHalfWidth, approach };
    }

    const near = bankFrom(first, -1),
      far = bankFrom(last, 1);
    const seed =
      (level.landscapeSeed ?? 59) ^
      Math.imul(near.edge + 1, 374761393) ^
      Math.imul(cross + 1, 668265263);
    const profile = bridgeProfile(near, far, design, seed, bankHeight);
    const start = near.edge === coordinate(first) ? profile.start : coordinate(first);
    const end = far.edge === coordinate(last) + 2 ? profile.end : coordinate(last) + 2;
    const length = end - start;
    const bounds = new THREE.Box3();

    function mount(geometry: THREE.BufferGeometry, material: THREE.Material) {
      const positions = geometry.getAttribute('position');
      const wear = new Float32Array(positions.count * 4);
      const side = winter ? new Float32Array(positions.count) : null;

      for (let i = 0; i < positions.count; i++) {
        const at = start + positions.getX(i);
        wear[4 * i] = at + (seed % 251);
        wear[4 * i + 1] = positions.getZ(i);
        wear[4 * i + 2] = positions.getY(i);
        wear[4 * i + 3] = Math.min(at - profile.start, profile.end - at);
        if (side) side[i] = positions.getZ(i);
        const p = profile.point(at, positions.getZ(i));
        positions.setXYZ(i, p.at - start, p.height + positions.getY(i), p.side);
      }

      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      bounds.union(geometry.boundingBox!);
      geometry.setAttribute('bridgeSurface', new THREE.BufferAttribute(wear, 4));
      if (side) geometry.setAttribute('deckSide', new THREE.BufferAttribute(side, 1));
      const mesh = new THREE.Mesh(geometry, winter ? snowMaterial(material, true) : material);
      mesh.position.set(horizontal ? start : cross, 0, horizontal ? cross : start);
      if (!horizontal) mesh.rotation.y = -Math.PI / 2;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }

    const footing = (at: number, side: number) => {
      const p = profile.point(start + at, side);
      return bankHeight(p.at, p.side) - p.height;
    };

    if (design.style === 'stone') {
      mount(stoneBridge(length, design, profile.memberScale, seed, footing), stone);
    } else {
      mount(woodenBridge(length, design, first, footing, profile.memberScale), wood);
    }

    const surface = (x: number, z: number) => {
      return profile.heightAt(horizontal ? x : z, horizontal ? z - cross : cross - x, start, end);
    };

    const minSide = horizontal ? bounds.min.z : -bounds.max.z;
    const maxSide = horizontal ? bounds.max.z : -bounds.min.z;

    for (
      let along = Math.floor((start + bounds.min.x) / 2);
      along <= Math.floor((start + bounds.max.x) / 2);
      along++
    ) {
      for (
        let side = Math.floor((cross + minSide) / 2);
        side <= Math.floor((cross + maxSide) / 2);
        side++
      ) {
        const id = horizontal ? side * level.width + along : along * level.width + side;
        const list = heights.get(id) ?? [];
        list.push(surface);
        heights.set(id, list);
      }
    }
  }

  return {
    group,
    heightAt(x: number, z: number) {
      const candidates = heights.get(Math.floor(z / 2) * level.width + Math.floor(x / 2));
      return candidates ? Math.max(...candidates.map((surface) => surface(x, z))) : -Infinity;
    },
    dispose() {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      stone.dispose();
      wood.dispose();
    },
  };
}
