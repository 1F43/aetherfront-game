// Place grass clumps and paving stones along the edges of paths.

import * as THREE from 'three';
import { BUILDING_STATS } from '../constants';
import { regionFor } from '../generateRealm';
import type { LevelData } from '../types';
import { meadowMargin, type buildLandSurface } from './landSurface';
import type { ShrubSite } from './shrub';
import { soilNoise, type PavingRun } from './roadSurface';
import type { GroundConditions } from './groundConditions';

export const grassNames = ['Low meadow grass', 'Meadow grass', 'High meadow grass'] as const;

const bladeCounts = [84, 28, 9];

function meadowBlades(form: number, detail: number) {
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const roots: number[] = [];
  const indices: number[] = [];
  const count = bladeCounts[detail];

  for (let i = 0; i < count; i++) {
    const random = (offset: number) =>
      THREE.MathUtils.euclideanModulo(Math.sin(i * 43.7 + form * 63.4 + offset) * 7138.3, 1);
    // Even the first few blades must cover the whole clump at a distance.
    const radius = 0.67 * Math.sqrt((0.5 + i * 0.754877666) % 1);
    const theta = i * 3.577 + form;
    const x = radius * Math.cos(theta),
      z = radius * Math.sin(theta);
    const height = (0.82 + 0.35 * random(23)) * [0.18, 0.21, 0.235][form];
    const angle = (random(3) - 0.5) * 3.6;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const reach = (0.065 + 0.16 * random(17)) * [0.58, 0.92, 0.85][form];
    const width =
      (0.037 + 0.027 * random(16)) *
      (detail === 0 ? [0.77, 0.94, 1.12][form] : detail === 1 ? 1.86 : 2.28);
    const face = 6.28 * random(13),
      light = 0.94 + 0.12 * random(7);
    const fadeAt = i < bladeCounts[2] ? 50 : i < bladeCounts[1] ? 26 : 10;

    function vertex(t: number, side: number) {
      const bend = reach * t * (0.24 + 0.76 * t);
      const edge = width * side * (1 - 0.58 * t);
      positions.push(
        x + dx * bend + Math.cos(face) * edge,
        height * t,
        z + dz * bend + Math.sin(face) * edge,
      );
      roots.push(x, t, z, fadeAt);
      normals.push(dx * t * 0.32, 0.96, dz * t * 0.32);
      colors.push(light * (0.44 + 1.01 * t), light * (0.6 + 0.8 * t), light * (0.56 + 0.45 * t));
    }

    let base = positions.length / 3;
    vertex(0, -1);
    vertex(0, 1);
    if (detail === 0 && i % 2 === 0) {
      vertex(0.55, -1);
      vertex(0.55, 1);
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      base += 2;
    }

    vertex(1, 0);
    indices.push(base, base + 2, base + 1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('bladeRoot', new THREE.Float32BufferAttribute(roots, 4));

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
    const near = meadowBlades(form, 0);
    const middle = meadowBlades(form, 1);
    const far = meadowBlades(form, 2);
    near.name = name;

    return { near, middle, far };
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
  const pressure = meadow ? conditions.grassPressure() : null;

  foliage.onBeforeCompile = (shader) => {
    shader.uniforms.meadowTime = breeze;
    shader.uniforms.meadowWind = conditions.wind;
    shader.uniforms.grassPressure = { value: pressure };
    shader.vertexShader =
      `
        uniform float meadowTime;
        uniform vec3 meadowWind;
        uniform sampler2D grassPressure;
        attribute vec4 bladeRoot;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
          #include <begin_vertex>
          float t = bladeRoot.y;
          float phase = dot(sampleXZ, meadowWind.xy) - meadowTime * 1.38;
          float ripple = sin(dot(sampleXZ, vec2(.74, -1.08)) + .81 * meadowTime);
          float wave = sin(.88 * phase + .86 * ripple) + .36 * sin(2.34 * phase + ripple);
          vec2 lean = meadowWind.xy * (.08 * wave + meadowWind.z * (.24 + .13 * wave));
          ${
            pressure
              ? `
                vec2 contactUV = sampleXZ / burnSize;
                if (all(greaterThan(contactUV, vec2(0.))) && all(lessThan(contactUV, vec2(1.)))) {
                  vec3 contact = textureLod(grassPressure, contactUV, 0.).rgb;
                  lean += .88 * (2. * contact.xy - contact.z);
                  transformed.y *= 1. - .81 * contact.z * t;
                }
              `
              : ''
          }
          float flex = t * position.y * length(instanceMatrix[1].xyz) /
                       dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
          transformed.xz +=
              vec2(dot(instanceMatrix[0].xz, lean), dot(instanceMatrix[2].xz, lean)) * flex;
          float fade = smoothstep(bladeRoot.w, bladeRoot.w + 11.,
                                  distance(cameraPosition, instanceMatrix[3].xyz));
          transformed = mix(transformed, vec3(bladeRoot.x, 0., bladeRoot.z), fade);
          vColor.rgb *= 1. + .054 * t * wave;
        `,
      );
  };

  foliage.customProgramCacheKey = () => 'meadow-' + meadow;
  surface.tintFromGround(foliage, 'grass');
  conditions.vegetation(foliage);
  const bankGrass = new THREE.Color(region === 'winter' ? '#9d9f87' : '#aca478');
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

  const chunk = 8;

  for (const { left, top, right, bottom, exterior } of patches)
    for (let row = top; row < bottom; row += chunk)
      for (let col = left; col < right; col += chunk) {
        const stands = grasses.map(() => ({
          blades: [] as THREE.Matrix4[],
          greens: [] as THREE.Color[],
        }));
        const paving: THREE.Matrix4[] = [];
        const minerals: THREE.Color[] = [];

        for (let j = row; j < Math.min(row + chunk, bottom); j++)
          for (let i = col; i < Math.min(col + chunk, right); i++) {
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
                const x = 2 * i + pitch * (ix + 0.5 + (random() - 0.5) * 0.38);
                const z = 2 * j + pitch * (iz + 0.5 + (random() - 0.5) * 0.38);
                if (surface.tilledAt(x, z)) continue;
                const traffic = surface.wearAt(x, z, 0);
                const pavingRate = surface.wearAt(x, z, 1);
                const cover = roadside ? surface.roadCover(x, z) : 0;
                const fringe = exterior ? surface.meadowFringe(x, z) : 1;

                if (
                  random() > fringe * (1 - traffic * 0.65) * (1 - pavingRate) ||
                  traffic > 0.46 ||
                  pavingRate > 0.27 ||
                  surface.inCascade(x, z)
                )
                  continue;

                const bank = surface.bankDistance(x, z);
                const turf = meadow ? surface.meadowAt(x, z, bank, color) : null;
                const growth =
                  turf?.growth ??
                  THREE.MathUtils.smoothstep(soilNoise(x * 0.31, z * 0.39, seed + 74), 0.24, 0.72);
                const shore = bank > -4 ? bank + surface.bareBankWidth(x, z) : bank;
                if (shore > 0.16 * (growth - 0.5)) continue;
                if (bankPlants && (bank < -3.8 || growth < 0.66 || random() > 0.22)) continue;

                const exposed = surface.rockExposure(x, z);
                if (
                  exposed > 0.38 &&
                  (surface.hillsideSoil(x, z) < 0.72 ||
                    Math.abs(surface.groundAt(x + 0.3, z) - surface.groundAt(x - 0.3, z)) > 0.16 ||
                    Math.abs(surface.groundAt(x, z + 0.3) - surface.groundAt(x, z - 0.3)) > 0.16)
                )
                  continue;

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

                const tall = Math.max(turf?.tall ?? growth * 0.35, 0.83 * shelter * (1 - canopy));
                const thickness = Math.max(growth, shelter);
                if (meadow && random() > (0.98 + 0.02 * thickness) * (1 - 0.62 * canopy)) continue;
                const verge = 1 - 0.48 * THREE.MathUtils.smoothstep(cover, 0.01, 0.42);
                const pressed =
                  (1 - 1.45 * traffic) * verge * (tile === 'forest' ? 0.74 + 0.26 * shelter : 1);
                const edge = THREE.MathUtils.smoothstep(shore, -0.85, 0.15);

                const bladeHeight =
                  (0.77 + 0.33 * thickness + 0.44 * tall) *
                  pressed *
                  (0.91 + 0.18 * random()) *
                  (1 - 0.67 * canopy) *
                  (1 - 0.65 * edge);

                const ground = surface.groundAt(x, z);
                normal
                  .set(
                    surface.groundAt(x - 0.22, z) - surface.groundAt(x + 0.22, z),
                    0.44,
                    surface.groundAt(x, z - 0.22) - surface.groundAt(x, z + 0.22),
                  )
                  .normalize();

                dummy.position.set(x, ground - 0.018, z);
                dummy.quaternion.setFromUnitVectors(up, normal);
                const wind = 1.2 + 2.5 * soilNoise(x * 0.14, z * 0.14, seed + 83);
                dummy.rotateY(wind + (random() - 0.5) * 1.8);
                const spread =
                  pitch * (1.02 + 0.1 * thickness + 0.1 * random()) * (1 - 0.76 * traffic);
                dummy.scale.set(spread, bladeHeight, spread);

                const habit =
                  0.48 * tall +
                  0.32 * growth +
                  0.2 * soilNoise(x * 1.24, z * 1.24, seed + 22) -
                  0.6 * traffic;
                const form = habit < 0.26 ? 0 : habit > 0.66 ? 2 : 1;
                dummy.updateMatrix();
                stands[form].blades.push(dummy.matrix.clone());
                if (!turf) color.copy(bankGrass);
                if (inkWeight > 0)
                  color.lerp(shrubInk.multiplyScalar(1 / inkWeight), 0.9 * shelter);
                stands[form].greens.push(color.multiplyScalar(1.02 + 0.1 * random()).clone());
              }
          }

        function batch(
          geo: THREE.BufferGeometry,
          mat: THREE.Material,
          poses: THREE.Matrix4[],
          tints: THREE.Color[],
          grass?: (typeof grasses)[number],
        ) {
          if (!poses.length) return;
          const mesh = new THREE.InstancedMesh(geo, mat, poses.length);
          poses.forEach((m, i) => {
            mesh.setMatrixAt(i, m);
            mesh.setColorAt(i, tints[i]);
          });
          mesh.castShadow = !grass;
          mesh.receiveShadow = true;
          mesh.computeBoundingSphere();
          meshes.push(mesh);

          if (!grass) {
            group.add(mesh);
            return;
          }
          const lod = new THREE.LOD();
          lod.position.copy(mesh.boundingSphere!.center);
          mesh.position.copy(lod.position).negate();
          lod.addLevel(mesh, 0);

          for (const [geometry, distance] of [
            [grass.middle, 21],
            [grass.far, 39],
          ] as const) {
            const distant = new THREE.InstancedMesh(geometry, mat, 0);
            distant.count = mesh.count;
            distant.instanceMatrix = mesh.instanceMatrix;
            distant.instanceColor = mesh.instanceColor;
            distant.boundingSphere = mesh.boundingSphere;
            distant.receiveShadow = true;
            distant.position.copy(mesh.position);
            lod.addLevel(distant, distance, 0.08);
            meshes.push(distant);
          }

          lod.addLevel(new THREE.Group(), 72);
          group.add(lod);
        }

        stands.forEach(({ blades, greens }, i) =>
          batch(grasses[i].near, foliage, blades, greens, grasses[i]),
        );
        batch(sett, stone, paving, minerals);
      }

  return {
    group,
    animate(seconds: number) {
      breeze.value = seconds;
    },
    dispose() {
      meshes.forEach((mesh) => mesh.dispose());
      grasses.forEach(({ near, middle, far }) => {
        near.dispose();
        middle.dispose();
        far.dispose();
      });
      sett.dispose();
      foliage.dispose();
      stone.dispose();
    },
  };
}
