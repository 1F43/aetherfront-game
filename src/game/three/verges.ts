// Place grass clumps and paving stones along the edges of paths.

import * as THREE from 'three';
import { BUILDING_STATS } from '../constants';
import { regionFor } from '../generateRealm';
import type { LevelData } from '../types';
import { meadowMargin, type buildLandSurface } from './landSurface';
import { meadowPalettes } from './meadow';
import type { ShrubSite } from './shrub';
import { soilNoise, type PavingRun } from './roadSurface';
import type { GroundConditions } from './groundConditions';

export const grassNames = ['Low meadow grass', 'Meadow grass', 'High meadow grass'] as const;

function meadowBlades(form: number, distant = false) {
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const roots: number[] = [];
  const count = distant ? [7, 6, 8][form] : [20, 14, 18][form];

  for (let i = 0; i < count; i++) {
    const random = (offset: number) =>
      THREE.MathUtils.euclideanModulo(Math.sin(i * 43.7 + form * 63.4 + offset) * 7138.3, 1);
    const x = (random(2) - 0.5) * 1.44,
      z = (random(7) - 0.5) * 1.44;
    const height = (0.1 + 0.12 * random(23)) * [0.53, 1, 1.18][form];
    const angle = (random(3) - 0.5) * (form === 1 ? 2.45 : 6.28);
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const reach = (0.21 + 0.26 * random(17)) * [1.25, 1.14, 0.65][form];
    const width = (0.043 + 0.032 * random(16)) * (distant ? 1.22 : 1);
    const arc = 0.23 * (random(13) - 0.5);

    function vertex(t: number, side: number) {
      const bend = reach * t * (form === 2 ? 0.14 + 0.86 * t : form === 1 ? 0.5 + 0.5 * t : 1);
      const edge = width * side * (0.67 + 0.38 * Math.sin(t * Math.PI) - 0.64 * t * t);
      const sweep = arc * t * t + edge;
      positions.push(
        x + dx * bend - dz * sweep,
        height * Math.sin(t * [2.58, 2.03, 1.66][form]),
        z + dz * bend + dx * sweep,
      );
      roots.push(x, t, z);
      normals.push(dx * t * 0.28, 0.98, dz * t * 0.28);
      colors.push(0.9 + 0.15 * t, 0.92 + 0.12 * t, 0.88 + 0.14 * t);
    }

    const segments = distant ? 2 : form === 0 ? 3 : 4;

    for (let j = 0; j < segments; j++) {
      const a = j / segments,
        b = (j + 1) / segments;
      vertex(a, -1);
      vertex(b, -1);
      vertex(a, 1);
      vertex(a, 1);
      vertex(b, -1);
      vertex(b, 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('bladeRoot', new THREE.Float32BufferAttribute(roots, 3));

  return geometry;
}

function wornSett() {
  const outline = [
    [-0.52, -0.16],
    [-0.32, -0.43],
    [0.1, -0.48],
    [0.42, -0.32],
    [0.46, 0.09],
    [0.3, 0.36],
    [-0.12, 0.47],
    [-0.45, 0.29],
  ];

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (const [scale, h, shade] of [
    [0.88, -0.48, 0.66],
    [1, 0.02, 0.82],
    [0.72, 0.28, 0.99],
  ]) {
    for (const [x, z] of outline) {
      positions.push(x * scale, h + 0.11 * x - 0.09 * z, z * scale);
      colors.push(shade, shade * 0.99, shade * 0.96);
    }
  }

  positions.push(0.08, 0.32, -0.07);
  colors.push(1.04, 1.03, 1);

  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    for (const ring of [0, 8])
      indices.push(ring + i, ring + i + 8, ring + j, ring + j, ring + i + 8, ring + j + 8);
    indices.push(16 + i, 24, 16 + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  return geo;
}

export function buildVerges(
  level: LevelData,
  surface: ReturnType<typeof buildLandSurface>,
  shrubs: ShrubSite[],
  conditions: GroundConditions,
) {
  const group = new THREE.Group();
  const region = regionFor(level);
  const meadow = region === 'forest' || region === 'falls' || region === 'mountains';
  const bankPlants = region === 'desert' || region === 'winter';
  const shrubsByTile = new Map<number, ShrubSite[]>();

  for (const shrub of shrubs) {
    const radius = 1 + 1.58 * shrub.size;

    for (
      let row = Math.max(0, Math.floor((shrub.z - radius) / 2));
      row <= Math.min(level.height - 1, Math.floor((shrub.z + radius) / 2));
      row++
    )
      for (
        let col = Math.max(0, Math.floor((shrub.x - radius) / 2));
        col <= Math.min(level.width - 1, Math.floor((shrub.x + radius) / 2));
        col++
      ) {
        const id = row * level.width + col;
        let nearby = shrubsByTile.get(id);
        if (!nearby) shrubsByTile.set(id, (nearby = []));
        nearby.push(shrub);
      }
  }

  const grasses = grassNames.map((name, form) => {
    const near = meadowBlades(form),
      far = meadowBlades(form, true);
    near.name = name;
    return { near, far };
  });

  const sett = wornSett();
  sett.name = 'Paving sett';
  const foliage = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 1,
  });
  const stone = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
  const breeze = { value: 0 };

  foliage.onBeforeCompile = (shader) => {
    shader.uniforms.meadowTime = breeze;
    shader.uniforms.meadowWind = conditions.wind;
    shader.vertexShader =
      'uniform float meadowTime; uniform vec3 meadowWind; attribute vec3 bladeRoot;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
          #include <begin_vertex>
          vec2 rootKey = instanceMatrix[3].xz + bladeRoot.xz * 3.73;
          float twist =
              fract(dot(fract(rootKey * vec2(.1031, .1379)), fract(rootKey.yx * .3183) + 13.37)) -
              .5;
          vec2 blade = transformed.xz - bladeRoot.xz;
          transformed.xz += vec2(-blade.y, blade.x) * twist * .89 * bladeRoot.y;
          transformed.y *= 1. + twist * .52 * bladeRoot.y;
          vec2 windInClump = vec2(dot(normalize(instanceMatrix[0].xz), meadowWind.xy),
                                  dot(normalize(instanceMatrix[2].xz), meadowWind.xy));
          float sway = sin(meadowTime * 1.38 + dot(instanceMatrix[3].xz, vec2(.27, .44)));
          float gust =
              .78 + .34 * sin(meadowTime * 2.5 - dot(instanceMatrix[3].xz, meadowWind.xy) * .65);
          transformed.xz +=
              windInClump * position.y * position.y * (.27 * sway + meadowWind.z * gust);
        `,
      );
  };

  surface.tintFromGround(foliage, 'grass');
  conditions.vegetation(foliage);
  const bladeTints = (
    meadow ? meadowPalettes[region] : ['#9a9b76', '#989d6d', '#828f79', '#ada47e']
  ).map((hex) => new THREE.Color(hex));
  const blocked = new Set<number>();

  for (const b of level.buildings) {
    const { wTiles, hTiles } = BUILDING_STATS[b.kind];
    for (let j = 0; j < hTiles; j++)
      for (let i = 0; i < wTiles; i++) blocked.add((b.tileY + j) * level.width + b.tileX + i);
  }

  const seed = (level.landscapeSeed ?? 59) >>> 0;
  let state = seed;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const stones = ['#927f6b', '#aca492', '#827f72', '#9b9788', '#a19178'].map(
    (hex) => new THREE.Color(hex),
  );

  const localStone = new THREE.Color(
    {
      forest: '#b5a17a',
      falls: '#a69b82',
      mountains: '#999185',
      winter: '#adb4ba',
      desert: '#c7996e',
      lava: '#787480',
    }[region],
  );

  const meshes: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const color = new THREE.Color(),
    shrubInk = new THREE.Color();
  const laidStones = new Map<number, { x: number; z: number }[]>();
  const binSize = 0.13;
  const binsAcross = Math.ceil((2 * level.width) / binSize) + 2;

  function stoneFits(x: number, z: number) {
    const bin = Math.floor(x / binSize) + binsAcross * Math.floor(z / binSize);

    for (let v = -1; v <= 1; v++)
      for (let u = -1; u <= 1; u++) {
        const neighbors = laidStones.get(bin + v * binsAcross + u);
        if (neighbors?.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < binSize ** 2)) return false;
      }

    const points = laidStones.get(bin) ?? [];
    points.push({ x, z });
    laidStones.set(bin, points);
    return true;
  }

  function paveRun(
    { points, radius, doorstep }: PavingRun,
    poses: THREE.Matrix4[],
    tints: THREE.Color[],
  ) {
    const lengths = points.slice(1).map((p, k) => Math.hypot(p.x - points[k].x, p.y - points[k].y));
    const length = lengths.reduce((sum, segment) => sum + segment, 0);
    const rows = Math.max(1, Math.round(length / (doorstep ? 0.125 : 0.087)));
    const spacing = doorstep ? 0.151 : 0.121;
    const intact = doorstep ? 0.8 : 0.74 + 0.25 * THREE.MathUtils.smoothstep(radius, 0.125, 0.19);
    let segment = 0,
      start = 0;

    for (let row = 0; row < rows; row++) {
      const distance = ((row + 0.3 + 0.4 * random()) * length) / rows;

      while (segment + 1 < lengths.length && distance > start + lengths[segment]) {
        start += lengths[segment];
        segment++;
      }

      const a = points[segment];
      const b = points[segment + 1];
      const span = lengths[segment];
      if (span < 0.0001) continue;
      const dx = (b.x - a.x) / span,
        dz = (b.y - a.y) / span;
      const cx = a.x + dx * (distance - start);
      const cz = a.y + dz * (distance - start);

      for (let course = -2; course <= 2; course++) {
        const offset = (course + (row % 2) * 0.5 + (random() - 0.5) * 0.56) * spacing;
        if (Math.abs(offset) > radius * 1.45) continue;
        const x = 2 * (cx + dz * offset),
          z = 2 * (cz - dx * offset);
        const tile = Math.floor(z / 2) * level.width + Math.floor(x / 2);
        const amount = surface.wearAt(x, z, 1);

        if (
          random() > amount * intact ||
          blocked.has(tile) ||
          level.tiles[tile] === 'bridge' ||
          level.tiles[tile] === 'water' ||
          surface.bankDistance(x, z) > -0.2
        )
          continue;

        const h = surface.groundAt(x, z);
        normal
          .set((h - surface.groundAt(x + 0.1, z)) * 10, 1, (h - surface.groundAt(x, z + 0.1)) * 10)
          .normalize();
        if (normal.y < 0.8 || !stoneFits(x, z)) continue;
        const reveal = 0.54 + 0.46 * amount;
        dummy.position.set(x, h - 0.009 - 0.014 * (1 - amount) - 0.006 * random(), z);
        dummy.quaternion.setFromUnitVectors(up, normal);
        dummy.rotateY(Math.atan2(dx, dz) + (random() - 0.5) * 1.48 + (row % 2) * Math.PI);
        dummy.scale.set(
          spacing * (1.29 + 0.7 * random()) * reveal,
          0.084 + 0.027 * random(),
          ((2 * length) / rows) * (0.68 + 0.36 * random()) * reveal,
        );
        dummy.updateMatrix();
        poses.push(dummy.matrix.clone());

        tints.push(
          color
            .copy(stones[Math.floor(random() * stones.length)])
            .lerp(localStone, 0.61)
            .multiplyScalar(0.87 + 0.2 * random())
            .clone(),
        );
      }
    }
  }

  const grassSteps = meadow && level.width <= 72 ? 4 : 3;
  const { width, height } = level;
  const margin = meadowMargin / 2;
  const patches = [{ left: 0, top: 0, right: width, bottom: height, exterior: false }];

  if (meadow || bankPlants)
    patches.push(
      { left: -margin, top: -margin, right: width + margin, bottom: 0, exterior: true },
      {
        left: -margin,
        top: height,
        right: width + margin,
        bottom: height + margin,
        exterior: true,
      },
      { left: -margin, top: 0, right: 0, bottom: height, exterior: true },
      { left: width, top: 0, right: width + margin, bottom: height, exterior: true },
    );

  for (const { left, top, right, bottom, exterior } of patches)
    for (let row = top; row < bottom; row += 12)
      for (let col = left; col < right; col += 12) {
        const stands = grasses.map(() => ({
          blades: [] as THREE.Matrix4[],
          greens: [] as THREE.Color[],
        }));
        const paving: THREE.Matrix4[] = [];
        const minerals: THREE.Color[] = [];

        for (let j = row; j < Math.min(row + 12, bottom); j++)
          for (let i = col; i < Math.min(col + 12, right); i++) {
            const id = exterior ? -1 : j * width + i;
            const tile = exterior ? 'ground' : level.tiles[id];
            for (const run of surface.pavingRuns.get(id) ?? []) paveRun(run, paving, minerals);
            if (blocked.has(id) || !['ground', 'road', 'lane', 'forest', 'rock'].includes(tile))
              continue;
            if (!meadow && (!bankPlants || surface.bankDistance(2 * i + 1, 2 * j + 1) < -5))
              continue;

            const patchX = 2 * i + 1,
              patchZ = 2 * j + 1;
            if (exterior && surface.meadowFringe(patchX, patchZ) < 0.01) continue;
            const roadside =
              meadow &&
              !exterior &&
              (tile === 'lane' ||
                tile === 'road' ||
                surface.roadCover(patchX - 0.7, patchZ) +
                  surface.roadCover(patchX + 0.7, patchZ) +
                  surface.roadCover(patchX, patchZ - 0.7) +
                  surface.roadCover(patchX, patchZ + 0.7) >
                  0.02);

            const steps = roadside ? grassSteps + 1 : grassSteps;
            const nearbyShrubs = shrubsByTile.get(id);

            for (let iz = 0; iz < steps; iz++)
              for (let ix = 0; ix < steps; ix++) {
                const pitch = 2 / steps;
                const x = 2 * i + pitch * (ix + 0.5 + (random() - 0.5) * 0.75);
                const z = 2 * j + pitch * (iz + 0.5 + (random() - 0.5) * 0.75);
                if (surface.tilledAt(x, z)) continue;
                const fertile =
                  0.68 * soilNoise(x * 0.28, z * 0.28, seed + 74) +
                  0.32 * soilNoise(x * 0.81, z * 0.81, seed + 84);
                const traffic = surface.wearAt(x, z, 0);
                const pavingRate = surface.wearAt(x, z, 1);
                const growth = THREE.MathUtils.smoothstep(fertile, 0.24, 0.72);
                const cover = roadside ? surface.roadCover(x, z) : 0;
                const verge = cover > 0.045 && cover < 0.73 && traffic < 0.62;
                const density =
                  (meadow ? 1 : 0.06 + 0.88 * growth) * (exterior ? surface.meadowFringe(x, z) : 1);

                if (
                  random() > density * (1 - traffic * 0.65) * (1 - pavingRate) ||
                  traffic > 0.62 ||
                  pavingRate > 0.32 ||
                  surface.inCascade(x, z)
                )
                  continue;

                const bank = surface.bankDistance(x, z);
                if (bank > -3.4 && bank > -surface.bareBankWidth(x, z) + 0.16 * (fertile - 0.5))
                  continue;
                if (bankPlants && (bank < -3.8 || growth < 0.66 || random() > 0.22)) continue;
                const exposed = surface.rockExposure(x, z);

                if (
                  exposed > 0.38 &&
                  (surface.hillsideSoil(x, z) < 0.72 ||
                    Math.abs(surface.groundAt(x + 0.3, z) - surface.groundAt(x - 0.3, z)) > 0.16 ||
                    Math.abs(surface.groundAt(x, z + 0.3) - surface.groundAt(x, z - 0.3)) > 0.16)
                )
                  continue;

                const field =
                  0.75 * soilNoise(x * 0.13 + z * 0.045, z * 0.18, seed + 142) + 0.25 * fertile;
                let shelter = 0,
                  canopy = 0,
                  inkWeight = 0;
                shrubInk.setRGB(0, 0, 0);

                if (nearbyShrubs)
                  for (const shrub of nearbyShrubs) {
                    const radius = 1 + 1.58 * shrub.size;
                    const distanceSq = (x - shrub.x) ** 2 + (z - shrub.z) ** 2;
                    const weight = 1 - THREE.MathUtils.smoothstep(distanceSq, 0, radius * radius);
                    shelter = Math.max(shelter, weight);
                    canopy = Math.max(
                      canopy,
                      1 - THREE.MathUtils.smoothstep(distanceSq, 0, shrub.size ** 2),
                    );
                    inkWeight += weight;
                    shrubInk.r += weight * shrub.color.r;
                    shrubInk.g += weight * shrub.color.g;
                    shrubInk.b += weight * shrub.color.b;
                  }

                const tall = Math.max(
                  THREE.MathUtils.smoothstep(field, 0.53, 0.77),
                  0.83 * shelter * (1 - canopy),
                );
                const thickness = Math.max(growth, shelter);

                if (
                  meadow &&
                  random() > (0.11 + 0.37 * thickness + 0.46 * tall) * (1 - 0.35 * canopy)
                )
                  continue;
                const pressed =
                  (1 - 0.78 * traffic) *
                  (verge ? 0.72 : tile === 'forest' ? 0.74 + 0.26 * shelter : 1);
                const bladeHeight =
                  (0.36 + 1.66 * tall) * pressed * (0.8 + 0.34 * random()) * (1 - 0.6 * canopy);
                const ground = surface.groundAt(x, z);

                normal
                  .set(
                    ground - surface.groundAt(x + 0.24, z),
                    0.24,
                    ground - surface.groundAt(x, z + 0.24),
                  )
                  .normalize();

                dummy.position.set(x, ground - 0.014, z);
                dummy.quaternion.setFromUnitVectors(up, normal);
                const wind = 1.2 + 2.5 * soilNoise(x * 0.14, z * 0.14, seed + 83);
                dummy.rotateY(wind + (random() - 0.5) * 1.8);
                const spread = pitch * (0.78 + 0.46 * thickness + 0.25 * random());
                dummy.scale.set(spread, bladeHeight, spread);

                const habit =
                  0.48 * tall +
                  0.32 * fertile +
                  0.2 * soilNoise(x * 1.24, z * 1.24, seed + 22) -
                  0.6 * traffic;
                const form = habit < 0.26 ? 0 : habit > 0.66 ? 2 : 1;
                dummy.updateMatrix();
                stands[form].blades.push(dummy.matrix.clone());

                const stand = surface.meadowStand(x, z, bank);
                color.copy(bladeTints[stand]);
                if (inkWeight > 0)
                  color.lerp(shrubInk.multiplyScalar(1 / inkWeight), 0.9 * shelter);
                stands[form].greens.push(color.multiplyScalar(1.04 + 0.12 * random()).clone());
              }
          }

        function batch(
          geo: THREE.BufferGeometry,
          mat: THREE.Material,
          poses: THREE.Matrix4[],
          tints: THREE.Color[] | undefined,
          shadow: boolean,
          distantGrass?: THREE.BufferGeometry,
        ) {
          if (!poses.length) return;
          const mesh = new THREE.InstancedMesh(geo, mat, poses.length);
          poses.forEach((m, i) => {
            mesh.setMatrixAt(i, m);
            if (tints) mesh.setColorAt(i, tints[i]);
          });
          mesh.castShadow = shadow;
          mesh.receiveShadow = true;
          mesh.computeBoundingSphere();
          meshes.push(mesh);

          if (!distantGrass) {
            group.add(mesh);
            return;
          }
          const distant = new THREE.InstancedMesh(distantGrass, mat, 0);
          distant.count = mesh.count;
          distant.instanceMatrix = mesh.instanceMatrix;
          distant.instanceColor = mesh.instanceColor;
          distant.boundingSphere = mesh.boundingSphere;
          distant.receiveShadow = true;

          const lod = new THREE.LOD();
          lod.position.copy(mesh.boundingSphere!.center);
          mesh.position.copy(lod.position).negate();
          distant.position.copy(mesh.position);
          lod.addLevel(mesh, 0);
          lod.addLevel(distant, 30, 0.12);
          group.add(lod);
          meshes.push(distant);
        }

        stands.forEach(({ blades, greens }, i) =>
          batch(grasses[i].near, foliage, blades, greens, false, grasses[i].far),
        );
        batch(sett, stone, paving, minerals, true);
      }

  return {
    group,
    animate(seconds: number) {
      breeze.value = seconds;
    },
    dispose() {
      meshes.forEach((mesh) => mesh.dispose());
      grasses.forEach(({ near, far }) => {
        near.dispose();
        far.dispose();
      });
      sett.dispose();
      foliage.dispose();
      stone.dispose();
    },
  };
}
