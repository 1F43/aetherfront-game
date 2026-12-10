// Village buildings and props share geometry within a region.

import * as THREE from 'three';
import { regionFor } from '../generateRealm';
import type { LevelData } from '../types';
import { paintMaterial } from './paintedMaterial';
import type { ArchitecturePaint } from './architecturePaint';
import { wingGeometry } from './architectureForms';
import { villageCraft } from './villageCraft';
import { dustStructure } from './structureSnow';
import { createHouseKit, type HouseKind } from './villageHouse';
import { streetFacing } from '../villageFrontage';
import { villageStreetWidth } from '../villages';

export function createRegionalKit(paint: ArchitecturePaint) {
  const scene = new THREE.Group();
  const base = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });
  const atlas = paintMaterial(base(), 'atlas');
  const stone = paint.apply(base(), 'stone');
  const village = paint.apply(base(), 'village');
  const houses = createHouseKit();

  function add(name: string, geometry: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    scene.add(mesh);
  }

  for (const name of [
    'arch',
    'rubble',
    'ruin',
    'barrel',
    'crate',
    'hay',
    'hay_cart',
    'street_lamp',
    'well',
    'yard_rail',
  ] as const) {
    const material =
      name === 'well' ? village : ['arch', 'rubble', 'ruin'].includes(name) ? stone : atlas;
    add(name, villageCraft(name), material);
  }

  for (const kind of ['byre', 'gallery'] as const) add(kind, wingGeometry(kind), village);

  return {
    scene,
    houses,
    village,
    dispose() {
      scene.children.forEach((mesh) => {
        if (mesh instanceof THREE.Mesh) mesh.geometry.dispose();
      });
      houses.dispose();
      atlas.dispose();
      stone.dispose();
      village.dispose();
    },
  };
}

function isHouse(kind: string): kind is HouseKind {
  return ['cottage', 'farmhouse', 'hall', 'chapel', 'workshop', 'bakehouse'].includes(kind);
}

function noise(value: number) {
  const wave = Math.sin(value * 12.9898) * 43758.5453;
  return wave - Math.floor(wave);
}

export function buildRegionalScenery(
  level: LevelData,
  groundAt: (x: number, z: number) => number,
  tileSize: number,
  kit: ReturnType<typeof createRegionalKit>,
) {
  const region = regionFor(level);

  const group = new THREE.Group();
  const plots = new Set<number>();
  const { tiles, width } = level;
  const seed = (level.landscapeSeed ?? 59) % 983;
  const lavaStone = new THREE.Color('#726170');
  const assembly = new THREE.Object3D();
  const batches = new Map<string, { matrix: THREE.Matrix4; tint: THREE.Color }[]>();
  const houses: { model: string; kind: HouseKind; cell: number; mainStreet: boolean }[] = [];
  const wings = new Set(Object.values(level.villagePlots ?? {}).map((plot) => plot.wingTile));
  const white = new THREE.Color();

  const place = (
    model: string,
    x: number,
    z: number,
    size: number,
    angle: number,
    { tint = white, sink = 0.1, base = groundAt(x, z) } = {},
  ) => {
    assembly.position.set(x, base - sink, z);
    assembly.rotation.y = angle;
    assembly.scale.setScalar(size);
    assembly.updateMatrix();
    const batch = batches.get(model) ?? [];
    batch.push({ matrix: assembly.matrix.clone(), tint });
    batches.set(model, batch);
  };

  tiles.forEach((tile, index) => {
    const col = index % width;
    const row = Math.floor(index / width);
    const x = (col + 0.5) * tileSize;
    const z = (row + 0.5) * tileSize;
    const roll = noise(seed + index);
    const angle = noise(index - seed) * Math.PI * 2;

    if (tile === 'village') {
      if (wings.has(index)) return;
      const plot =
        level.villagePlots?.[index] ??
        (index % 5 !== 0 && index % 3 === 0
          ? { kind: 'cottage' as const, facing: streetFacing(level, index), wingTile: undefined }
          : undefined);
      if (!plot) return;

      if (isHouse(plot.kind)) {
        const size = plot.kind === 'cottage' ? 0.89 + roll * 0.12 : 0.97 + roll * 0.06;
        const setback = plot.kind === 'chapel' ? 0.09 : 0.19;
        const cx = x - Math.sin(plot.facing) * setback;
        const cz = z - Math.cos(plot.facing) * setback;
        const frontCol = col + Math.round(Math.sin(plot.facing));
        const frontRow = row + Math.round(Math.cos(plot.facing));
        const front = frontRow * width + frontCol;

        const mainStreet =
          frontCol >= 0 &&
          frontCol < width &&
          (tiles[front] === 'road' ||
            (tiles[front] === 'lane' &&
              (level.villageLanes?.[front] ?? villageStreetWidth) >= villageStreetWidth));

        const model = 'house_' + index;
        houses.push({ model, kind: plot.kind, cell: index, mainStreet });
        place(model, cx, cz, size, plot.facing, { sink: 0.06 });
        const wing = plot.wingTile;

        if (
          wing !== undefined &&
          tiles[wing] === 'village' &&
          (plot.kind === 'hall' || plot.kind === 'farmhouse')
        ) {
          const sx = (wing % width) - col,
            sz = Math.floor(wing / width) - row;
          const reach = plot.kind === 'hall' ? 1.39 : 1.51;
          const recess = plot.kind === 'hall' ? 0.3 : 0.1;

          place(
            plot.kind === 'hall' ? 'gallery' : 'byre',
            cx + (sx * reach - Math.sin(plot.facing) * recess) * size,
            cz + (sz * reach - Math.cos(plot.facing) * recess) * size,
            size,
            plot.facing,
            { sink: 0.06, base: groundAt(cx, cz) },
          );

          plots.add(wing);
        }
      } else if (plot.kind === 'well') {
        place('well', x, z, tileSize * 0.7, plot.facing);
      } else if (plot.kind === 'market') {
        place(
          'crate',
          x + Math.sin(plot.facing) * 0.42,
          z + Math.cos(plot.facing) * 0.42,
          0.46,
          angle,
        );

        place(
          'barrel',
          x + Math.cos(plot.facing) * 0.49,
          z - Math.sin(plot.facing) * 0.49,
          0.36,
          -angle,
        );

        return;
      } else if (plot.kind === 'landmark') {
        const intact = region !== 'lava' && region !== 'mountains';
        const tint = region === 'lava' ? lavaStone : white;
        place(intact ? 'arch' : 'ruin', x, z, tileSize * 0.8, plot.facing, { tint });
        place('rubble', x + tileSize * 0.21, z + tileSize * 0.23, tileSize * 0.32, angle, {
          tint,
          sink: 0.035,
        });
      } else {
        return;
      }

      plots.add(index);
    }
  });

  const yards = new Set(level.villageYards);

  for (const id of yards) {
    const x = ((id % width) + 0.5) * tileSize;
    const z = (Math.floor(id / width) + 0.5) * tileSize;
    const roll = noise(id + seed * 2);
    const hasFlag = level.sectors.some(
      (sector) => sector.flagTileY * width + sector.flagTileX === id,
    );

    if (hasFlag) {
      place('street_lamp', x + 0.65, z - 0.5, 0.45, roll * Math.PI * 2, { sink: 0.04 });
      continue;
    }
    const bed = level.villageBeds?.[id];

    if (bed) {
      const sides = bed.across
        ? [
            [0, 1],
            [1, 0],
            [0, -1],
            [-1, 0],
          ]
        : [
            [1, 0],
            [0, -1],
            [-1, 0],
            [0, 1],
          ];

      if (noise(id - seed) < 0.5) sides.reverse();
      let rails = 0;
      const limit = roll < 0.09 ? 0 : roll < 0.33 ? 1 : 2;

      for (const [dx, dz] of sides) {
        if (rails >= limit) break;
        const col = (id % width) + dx;
        const row = Math.floor(id / width) + dz;
        const neighbor = row * width + col;

        if (
          col < 0 ||
          col >= width ||
          row < 0 ||
          row >= level.height ||
          yards.has(neighbor) ||
          !['ground', 'rock', 'forest'].includes(tiles[neighbor])
        )
          continue;

        for (const along of [-0.42, 0.42]) {
          place(
            'yard_rail',
            x + dx * 0.86 + dz * along,
            z + dz * 0.86 + dx * along,
            0.92,
            dx ? Math.PI / 2 : 0,
            { sink: 0.045 },
          );
        }

        rails++;
      }

      continue;
    }

    if (region === 'lava' || region === 'desert') {
      place('hay', x + 0.27, z - 0.36, 0.43, roll * Math.PI * 2, { sink: 0.06 });
      if (roll > 0.49) place('crate', x + 0.56, z - 0.45, 0.24, roll, { sink: 0.04 });
    } else {
      if (roll > 0.42) place('yard_rail', x, z - 0.72, 0.93, 0, { sink: 0.16 });
      if (roll > 0.82) place('hay_cart', x - 0.48, z + 0.4, 0.85, Math.PI / 2, { sink: 0.07 });
    }
  }

  const instances: THREE.InstancedMesh[] = [];

  function instantiate(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
  ) {
    const placements = batches.get(name);
    if (!placements?.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
    if (region === 'winter') dustStructure(mesh);
    placements.forEach(({ matrix, tint }, index) => {
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, tint);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    instances.push(mesh);
    group.add(mesh);
  }

  for (const source of kit.scene.children) {
    if (source instanceof THREE.Mesh) instantiate(source.name, source.geometry, source.material);
  }

  for (const house of houses) {
    const geometry = kit.houses.build(
      house.kind,
      region,
      level.landscapeSeed ?? 59,
      house.cell,
      house.mainStreet,
    );

    instantiate(house.model, geometry, kit.village);
  }

  return {
    group,
    plots,
    dispose() {
      instances.forEach((mesh) => mesh.dispose());
    },
  };
}
