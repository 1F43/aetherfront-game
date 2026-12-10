// Place clusters of rocks and plants on suitable patches of terrain.

import * as THREE from 'three';
import { fernFronds } from './meadow';
import { shrubGeometry, shrubNames, shrubPatches, shrubPigments, type ShrubSite } from './shrub';
import { soilNoise } from './roadSurface';
import { BUILDING_STATS } from '../constants';
import { addWoodland } from './woodland';
import type { buildLandSurface } from './landSurface';
import { regionFor } from '../generateRealm';
import type { LevelData } from '../types';
import type { FireState } from '../fireState';
import type { GroundConditions } from './groundConditions';

type Point = { x: number; z: number };

const hash = (x: number, z: number) => {
  const value = Math.sin(x * 84.77 + z * 19.31) * 43758.5453;
  return value - Math.floor(value);
};

export function addScenery(
  group: THREE.Group,
  level: LevelData,
  surface: ReturnType<typeof buildLandSurface>,
  conditions: GroundConditions,
  fire: FireState,
) {
  const resources: Array<{ dispose: () => void }> = [];
  const width = level.width * 2;
  const height = level.height * 2;
  const region = regionFor(level);

  const {
    inCascade,
    groundAt: groundHeight,
    rockExposure,
    bankDistance,
    roadCover,
    hillsideSoil,
  } = surface;

  const forest = region === 'forest' || region === 'falls' || region === 'mountains';
  const dummy = new THREE.Object3D();
  const vegetation: Point[] = [];

  function addBatch(source: THREE.InstancedMesh) {
    const triangles =
      (source.geometry.index?.count ?? source.geometry.attributes.position.count) / 3;
    if (source.count < 32 || triangles * source.count < 12000) {
      group.add(source);
      resources.push(source);
      return;
    }

    const cells = new Map<string, number[]>();
    const matrix = new THREE.Matrix4(),
      color = new THREE.Color();

    for (let i = 0; i < source.count; i++) {
      source.getMatrixAt(i, matrix);
      const key = Math.floor(matrix.elements[12] / 20) + '/' + Math.floor(matrix.elements[14] / 20);
      let cell = cells.get(key);
      if (!cell) cells.set(key, (cell = []));
      cell.push(i);
    }

    for (const ids of cells.values()) {
      const batch = new THREE.InstancedMesh(source.geometry, source.material, ids.length);
      ids.forEach((id, i) => {
        source.getMatrixAt(id, matrix);
        batch.setMatrixAt(i, matrix);
        if (source.instanceColor) {
          source.getColorAt(id, color);
          batch.setColorAt(i, color);
        }
      });

      batch.castShadow = source.castShadow;
      batch.receiveShadow = source.receiveShadow;
      batch.customDepthMaterial = source.customDepthMaterial;
      group.add(batch);
      resources.push(batch);
    }

    source.dispose();
  }

  for (let z = -70; z <= height + 70; z += 3.1) {
    for (let x = -70; x <= width + 70; x += 3.4) {
      const edge = Math.max(-x, x - width, -z, z - height);
      if (edge < 1.8 || (!forest && region !== 'winter')) continue;
      const seed = hash(x, z);
      const density = Math.sin(x * 0.27 + z * 0.2) * 0.12 + Math.cos(z * 0.17) * 0.13;
      const thinning = 0.38 * THREE.MathUtils.smoothstep(edge, 16, 70);
      if (seed < 0.57 + density + thinning) continue;

      const point = { x: x + seed * 1.8, z: z + hash(z, x) * 1.5 };
      if (
        bankDistance(point.x, point.z) < -0.65 &&
        !inCascade(point.x, point.z) &&
        rockExposure(point.x, point.z) < 0.48
      )
        vegetation.push(point);
    }
  }

  const orchard = new Set(level.orchardCells);
  const groves: (Point & { sapling?: boolean; orchard?: boolean })[] = [];
  level.tiles.forEach((tile, i) => {
    if (tile !== 'forest' && !fire.trees.has(i)) return;
    const x = (i % level.width) * 2 + 1;
    const z = Math.floor(i / level.width) * 2 + 1;
    if (inCascade(x, z)) return;

    if (orchard.has(i)) {
      groves.push({ x, z, orchard: true });
      return;
    }
    const dx = (hash(x, z) - 0.5) * 1.22,
      dz = (hash(z, x) - 0.5) * 1.22;
    groves.push({ x: x + dx, z: z + dz });
    if (forest && hash(i, 26) < 0.27 && !inCascade(x - dx, z - dz))
      groves.push({ x: x - dx, z: z - dz, sapling: true });
  });

  const time = { value: 0 };
  const gravel: THREE.Matrix4[] = [];
  level.tiles.forEach((tile, index) => {
    if (tile !== 'ground' && tile !== 'rock' && tile !== 'water' && tile !== 'forest') return;
    const col = index % level.width;
    const row = Math.floor(index / level.width);
    const centerX = col * 2 + 1,
      centerZ = row * 2 + 1;
    if (Math.abs(bankDistance(centerX, centerZ)) > 3.1) return;

    const deposit = surface.bankDeposit(centerX, centerZ);
    const shingle = Math.max(0, -deposit);
    if (hash(col, row + 42) > 0.23 + 0.68 * shingle - 0.18 * Math.max(0, deposit)) return;
    const toeX = centerX + (hash(index, 19) - 0.5) * 1.7;
    const toeZ = centerZ + (hash(index, 31) - 0.5) * 1.7;
    const rockSize = (0.1 + 0.22 * hash(col + 17, row + 24)) * (1 + 0.45 * shingle);
    const count = 4 + Math.round(12 * shingle);
    const nx = bankDistance(toeX + 0.32, toeZ) - bankDistance(toeX - 0.32, toeZ);
    const nz = bankDistance(toeX, toeZ + 0.32) - bankDistance(toeX, toeZ - 0.32);
    const bearing = Math.atan2(nx, -nz);

    for (let n = 0; n < count; n++) {
      const spread = Math.sqrt(n / (count - 1));
      const turn = n * 2.4 + hash(index, n) * 0.75;
      const along = Math.cos(turn) * spread * (0.67 + 0.66 * shingle);
      const across = Math.sin(turn) * spread * (0.42 + 0.41 * shingle);
      const x = toeX + Math.cos(bearing) * along - Math.sin(bearing) * across;
      const z = toeZ + Math.sin(bearing) * along + Math.cos(bearing) * across;
      const bank = bankDistance(x, z);

      if (
        (region === 'lava' && bank > -0.55) ||
        inCascade(x, z) ||
        roadCover(x, z) > 0.12 ||
        surface.tilledAt(x, z) ||
        bank < -0.65 - 1.38 * shingle ||
        bank > 1.52
      )
        continue;

      const radius = rockSize * (1 - 0.62 * spread) * (0.66 + 0.56 * hash(index + 13, n));
      const h = groundHeight(x, z);
      if (
        Math.max(Math.abs(h - groundHeight(x + 0.25, z)), Math.abs(h - groundHeight(x, z + 0.25))) >
        0.22
      )
        continue;
      dummy.position.set(x, h - radius * 0.12, z);
      dummy.rotation.set(
        0.14 * (hash(index, n) - 0.5),
        -bearing + 2.2 * hash(n, index),
        0.17 * (hash(n + 4, index) - 0.5),
      );
      dummy.scale.set(
        radius * (1.15 + 0.48 * hash(n, index)),
        radius * (0.48 + 0.23 * hash(index + 8, n)),
        radius,
      );
      dummy.updateMatrix();
      gravel.push(dummy.matrix.clone());
    }
  });

  if (gravel.length) {
    const pebble = new THREE.IcosahedronGeometry(1, 1);
    const vertices = pebble.attributes.position;

    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i),
        y = vertices.getY(i),
        z = vertices.getZ(i);
      const edge = 0.97 + 0.12 * Math.sin(3.2 * x + 2.5 * z) * Math.cos(2.8 * y - z);

      vertices.setXYZ(
        i,
        x * edge + 0.12 * y,
        Math.min(y, 0.72 + 0.12 * x - 0.09 * z),
        z * edge + 0.09 * x,
      );
    }

    pebble.computeVertexNormals();
    pebble.name = 'Bank stone';
    const mineral = new THREE.MeshStandardMaterial({ color: '#8d8c80', roughness: 0.86 });
    const stones = new THREE.InstancedMesh(pebble, mineral, gravel.length);
    gravel.forEach((matrix, i) => {
      stones.setMatrixAt(i, matrix);
      stones.setColorAt(i, new THREE.Color().setScalar(0.48 + hash(i, 42) * 0.72));
    });
    stones.castShadow = stones.receiveShadow = true;
    addBatch(stones);
    resources.push(pebble, mineral);
  }

  resources.push(
    addWoodland(
      group,
      [...groves, ...vegetation],
      region,
      level.landscapeSeed ?? 0,
      groundHeight,
      bankDistance,
      time,
      conditions,
    ),
  );

  const fernBeds: Point[] = [];
  const scrub: ShrubSite[][] = Array.from({ length: 2 * shrubNames.length }, () => []);
  const patchInks = shrubPatches[region].map((hex) => new THREE.Color(hex));
  const seed = level.landscapeSeed ?? 59;
  const reserved = new Set<number>([...(level.villageYards ?? []), ...orchard]);
  for (const flag of level.sectors) reserved.add(flag.flagTileY * level.width + flag.flagTileX);

  for (const b of level.buildings) {
    const { wTiles, hTiles } = BUILDING_STATS[b.kind];
    for (let j = 0; j < hTiles; j++)
      for (let i = 0; i < wTiles; i++) reserved.add((b.tileY + j) * level.width + b.tileX + i);
  }

  const openGround = (x: number, z: number) => {
    if (x < 0 || z < 0 || x >= width || z >= height)
      return forest && surface.meadowFringe(x, z) > 0.04;
    const id = Math.floor(z / 2) * level.width + Math.floor(x / 2);
    const tile = level.tiles[id];

    return (
      !reserved.has(id) &&
      (tile === 'ground' || tile === 'forest' || tile === 'rock') &&
      roadCover(x, z) < 0.15 &&
      surface.wearAt(x, z, 0) < 0.23
    );
  };

  function plantable(x: number, z: number, r: number) {
    if (
      !openGround(x, z) ||
      !openGround(x - r, z) ||
      !openGround(x + r, z) ||
      !openGround(x, z - r) ||
      !openGround(x, z + r) ||
      surface.tilledAt(x, z) ||
      inCascade(x, z) ||
      bankDistance(x, z) > -surface.bareBankWidth(x, z) - r * 0.5
    )
      return false;

    if (rockExposure(x, z) > 0.57 && hillsideSoil(x, z) < 0.47) return false;
    const h = groundHeight(x, z);
    return (
      Math.abs(groundHeight(x + 0.42, z) - h) < 0.29 &&
      Math.abs(groundHeight(x, z + 0.42) - h) < 0.29
    );
  }

  const climate = forest ? 1 : region === 'winter' ? 0.48 : region === 'desert' ? 0.33 : 0.13;
  const occupied = new Set<string>();

  function plantShrub(x: number, z: number, size: number) {
    const cell = Math.floor(x / 0.68) + '/' + Math.floor(z / 0.68);
    if (occupied.has(cell) || !plantable(x, z, 0.71 * size)) return false;
    occupied.add(cell);
    const variant = Math.floor(hash(x + 17, z + 71) * scrub.length);
    const patch = soilNoise(x * 0.19, z * 0.19, seed + 221) + 0.16 * (hash(z + 9, x) - 0.5);
    const swatch = patch < 0.27 ? 4 : patch < 0.45 ? 0 : patch < 0.63 ? 1 : patch < 0.79 ? 2 : 3;
    const color = patchInks[swatch].clone().lerp(patchInks[(variant + 1) % patchInks.length], 0.17);
    scrub[variant].push({ x, z, size, color });

    return true;
  }

  for (const tree of groves) {
    if (tree.orchard || tree.sapling || hash(tree.x + (seed % 113), tree.z + 43) > 0.88 * climate)
      continue;
    const bearing = hash(tree.z + 25, tree.x) * Math.PI * 2;
    let clusters = 0;

    for (let attempt = 0; attempt < 7 && clusters < 2; attempt++) {
      const a = bearing + attempt * 2.39996;
      const radius = 1.8 + 1.15 * hash(tree.x + attempt, tree.z);
      const x = tree.x + radius * Math.cos(a),
        z = tree.z + radius * Math.sin(a);
      if (!openGround(x, z)) continue;

      if (
        attempt < 5 &&
        x >= 0 &&
        z >= 0 &&
        x < width &&
        z < height &&
        level.tiles[Math.floor(z / 2) * level.width + Math.floor(x / 2)] === 'forest'
      )
        continue;

      const size = (0.35 + 0.51 * hash(x, z) ** 1.35) * (forest ? 1 : 0.79);
      if (!plantShrub(x, z, size)) continue;
      clusters++;
      const alongX = -Math.sin(a),
        alongZ = Math.cos(a);
      plantShrub(x + alongX * size, z + alongZ * size, size * (0.44 + 0.22 * hash(z, x)));

      if (forest)
        for (let n = 0; n < 3; n++) {
          const arc = a - 0.95 + n * 0.86,
            distance = size * (1 + 0.38 * hash(z + n, x));
          const fx = x + distance * Math.cos(arc),
            fz = z + distance * Math.sin(arc);
          if (plantable(fx, fz, 0.32)) fernBeds.push({ x: fx, z: fz });
        }
    }
  }

  const fringe = forest ? 9 : 0;

  for (let row = -fringe; row < level.height + fringe; row++)
    for (let col = -fringe; col < level.width + fringe; col++) {
      const x = 2 * (col + 0.12 + 0.76 * hash(row + 0.4, col));
      const z = 2 * (row + 0.12 + 0.76 * hash(col + 0.72, row));
      if (!openGround(x, z)) continue;
      const edge = surface.woodlandEdge(x, z);
      const distance = bankDistance(x, z);
      const upperBank = distance < 0 ? 1 - THREE.MathUtils.smoothstep(-distance, 2.4, 5.6) : 0;

      const verge = Math.min(
        1,
        roadCover(x - 1.2, z) +
          roadCover(x + 1.2, z) +
          roadCover(x, z - 1.2) +
          roadCover(x, z + 1.2),
      );

      const drift = soilNoise(x * 0.17 + z * 0.06, z * 0.2, seed + 246);
      const habitat = Math.max(0.68 * edge, 0.6 * upperBank, 0.92 * verge);
      const density =
        (0.055 + 0.24 * THREE.MathUtils.smoothstep(drift, 0.48, 0.8) + 0.35 * habitat) * climate;
      if (hash(x + (seed % 117), z) >= density * surface.meadowFringe(x, z)) continue;
      const bearing = 6.28 * soilNoise(x * 0.12, z * 0.12, seed + 32);
      const size = (0.21 + 0.49 * hash(z, x) ** 1.4 + 0.12 * habitat) * (forest ? 1 : 0.77);
      const count = 1 + Number(drift > 0.43) + Number(drift > 0.68 && habitat > 0.25);

      for (let n = 0; n < count; n++) {
        const step = n === 0 ? 0 : n === 1 ? 0.88 : -1.09;
        const px = x + Math.cos(bearing) * step * size;
        const pz = z + Math.sin(bearing) * step * size;
        const spread = size * (n === 0 ? 1 : 0.48 + 0.31 * hash(px, pz));
        if (!plantShrub(px, pz, spread)) continue;

        if (forest && edge > 0.2 && hash(pz, px) < 0.42) {
          const fx = px - 0.65 * spread,
            fz = pz + 0.45 * spread;
          if (plantable(fx, fz, 0.13)) fernBeds.push({ x: fx, z: fz });
        }
      }
    }

  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const tint = new THREE.Color();
  const leaves = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 1,
  });
  surface.tintFromGround(leaves, 'scrub');

  const leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  conditions.vegetation(leaves);
  conditions.vegetation(leafDepth);
  resources.push(leaves, leafDepth);

  scrub.forEach((points, variant) => {
    if (!points.length) return;
    const geo = shrubGeometry(region, variant);
    const [, middle, light] = shrubPigments(region, variant % shrubNames.length);
    const base = middle.lerp(light, 0.23);
    const bushes = new THREE.InstancedMesh(geo, leaves, points.length);

    points.forEach(({ x, z, size, color }, i) => {
      const h = groundHeight(x, z),
        roll = hash(z, x);
      normal.set(h - groundHeight(x + 0.3, z), 0.3, h - groundHeight(x, z + 0.3)).normalize();
      dummy.position.set(x, h - 0.012, z);
      dummy.quaternion.setFromUnitVectors(up, normal);
      dummy.rotateY(hash(x, z) * Math.PI * 2);
      dummy.scale.set(size, size * (0.51 + 0.39 * roll), size * (0.64 + 0.43 * hash(x + 46, z)));
      dummy.updateMatrix();
      bushes.setMatrixAt(i, dummy.matrix);
      tint.setRGB(
        0.2 + (0.8 * color.r) / base.r,
        0.2 + (0.8 * color.g) / base.g,
        0.2 + (0.8 * color.b) / base.b,
      );
      bushes.setColorAt(i, tint.multiplyScalar(0.87 + 0.16 * roll));
    });

    bushes.castShadow = bushes.receiveShadow = true;
    bushes.customDepthMaterial = leafDepth;
    addBatch(bushes);
    resources.push(geo);
  });

  if (forest) {
    const positions = fernBeds;
    if (positions.length) {
      const geometry = fernFronds();
      geometry.name = 'Fern';
      const material = new THREE.MeshStandardMaterial({
        color: region === 'falls' ? '#74a18b' : '#86a66c',
        vertexColors: true,
        side: THREE.DoubleSide,
        roughness: 1,
      });

      conditions.vegetation(material);
      const bed = new THREE.InstancedMesh(geometry, material, positions.length);
      positions.forEach(({ x, z }, i) => {
        const roll = hash(x, z);
        dummy.position.set(x, groundHeight(x, z) - 0.015, z);
        dummy.rotation.set(0, roll * Math.PI * 2, 0);
        dummy.scale.setScalar(0.56 + 0.35 * roll);
        dummy.updateMatrix();
        bed.setMatrixAt(i, dummy.matrix);
      });

      bed.receiveShadow = true;
      addBatch(bed);
      resources.push(geometry, material);
    }
  }

  return {
    shrubs: scrub.flat(),
    animate(seconds: number) {
      time.value = seconds;
    },
    dispose() {
      resources.forEach((resource) => resource.dispose());
    },
  };
}
