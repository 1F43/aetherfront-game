// Grow trees from branches and leaf clusters, then place them in groves.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { soilNoise } from './roadSurface';
import type { LevelData } from '../types';
import type { GroundConditions } from './groundConditions';
import { SHADOW_ONLY_LAYER } from './battleLighting';

export const treeSpecies = [
  'Crown oak',
  'River willow',
  'Silver birch',
  'Blue cedar',
  'Copper maple',
  'Snow fir',
  'Winter birch',
  'Ash snag',
  'Date palm',
] as const;

const palettes = [
  ['#846a49', '#517d4f', '#a8c96c'],
  ['#857354', '#52856a', '#a0cba0'],
  ['#d5cfb9', '#688950', '#b6ce74'],
  ['#79654e', '#446e63', '#8db197'],
  ['#865f47', '#aa693f', '#e7b36b'],
  ['#78665e', '#66888d', '#edf3eb'],
  ['#d7d3c7', '#89959b', '#d9e0d8'],
  ['#725858', '#806963', '#a38a7a'],
  ['#ab8960', '#54815e', '#b2c876'],
];

const wave = (i: number) => THREE.MathUtils.euclideanModulo(Math.sin(i * 61.73) * 14713.81, 1);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const radial = (angle: number, length: number, rise: number) =>
  v(Math.cos(angle) * length, rise, Math.sin(angle) * length);

export function treeGeometry(kind: number, variant: number) {
  const [bark, shade, light] = palettes[kind].map((hex) => new THREE.Color(hex));
  const parts: THREE.BufferGeometry[] = [];
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const faces: number[] = [];
  let distantLeafIndices = 0;
  const up = v(0, 1, 0),
    phase = variant * 1.83 + kind * 0.63;
  const rand = (n: number) => wave(n + phase * 17);

  function branch(base: THREE.Vector3, end: THREE.Vector3, foot: number, tip: number) {
    const axis = end.clone().sub(base);
    const g = new THREE.CylinderGeometry(tip, foot, axis.length(), 7);
    g.deleteAttribute('uv');
    const p = g.attributes.position,
      pigment: number[] = [];

    for (let i = 0; i < p.count; i++) {
      const value = 0.91 + (0.075 * p.getX(i)) / foot;
      pigment.push(bark.r * value, bark.g * value, bark.b * value);
    }

    g.setAttribute('color', new THREE.Float32BufferAttribute(pigment, 3));
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()));
    const mid = base.clone().lerp(end, 0.5);
    parts.push(g.translate(mid.x, mid.y, mid.z));
  }

  function vertex(p: THREE.Vector3, normal: THREE.Vector3, ink: THREE.Color) {
    const id = positions.length / 3;
    p.toArray(positions, positions.length);
    normal.toArray(normals, normals.length);
    ink.toArray(colors, colors.length);

    return id;
  }

  function leaf(
    root: THREE.Vector3,
    direction: THREE.Vector3,
    across: THREE.Vector3,
    normal: THREE.Vector3,
    ink: THREE.Color,
    fold: number,
  ) {
    const middle = root.clone().addScaledVector(direction, 0.51);
    const base = vertex(root, normal, ink);
    vertex(middle.clone().sub(across), normal, ink);
    vertex(
      middle.clone().addScaledVector(normal, fold),
      normal.clone().addScaledVector(up, 0.18).normalize(),
      ink,
    );
    vertex(root.clone().add(direction), normal, ink.clone().multiplyScalar(1.07));
    vertex(middle.clone().add(across), normal, ink);

    faces.push(
      base,
      base + 1,
      base + 2,
      base + 1,
      base + 3,
      base + 2,
      base + 2,
      base + 3,
      base + 4,
      base,
      base + 2,
      base + 4,
    );
  }

  const conifer = kind === 3 || kind === 5;
  const willow = kind === 1;
  const birch = kind === 2 || kind === 6;
  const bare = kind === 6 || kind === 7,
    palm = kind === 8;
  const trunkTop = conifer ? 3.45 : birch ? 3.12 : palm ? 2.75 : bare ? 2.55 : 2.35;
  const lean = conifer ? 0.13 : palm ? 0.48 : 0.28 + 0.22 * rand(12);
  const trunk = (t: number) => v(lean * t * Math.sin(2.7 * t + phase), trunkTop * t, lean * t * t);
  const foot = birch ? 0.095 : conifer ? 0.15 : 0.175;
  const woodyHeight = conifer ? 0.88 : 1;

  for (let j = 0; j < 4; j++)
    branch(
      trunk((woodyHeight * j) / 4),
      trunk((woodyHeight * (j + 1)) / 4),
      foot * (1 - 0.23 * j),
      foot * (0.77 - 0.23 * j),
    );

  if (!palm) {
    for (let j = 0; j < 4; j++)
      branch(trunk(0.11), radial(phase + j * 1.56, foot * 1.68, -0.06), foot * 0.66, foot * 0.21);
  }

  if (palm) {
    for (let j = 0; j < 13; j++) {
      const a = phase + j * 2.4,
        reach = 1.43 + 0.51 * rand(j);

      const frond = (t: number) =>
        trunk(1).add(
          radial(a, reach * t, 0.74 * Math.sin(t * Math.PI) - 0.29 * t + (j % 3) * 0.19 * t),
        );

      for (let s = 0; s < 3; s++)
        branch(frond(s / 3), frond((s + 1) / 3), 0.028 - 0.006 * s, 0.022 - 0.006 * s);

      for (let n = 1; n <= 11; n++) {
        const t = n / 12,
          width = 0.13 + 0.31 * Math.sin(t * Math.PI);

        for (const side of [-1, 1])
          leaf(
            frond(t),
            radial(a + side * 0.94, width, -0.18),
            radial(a + side * 2.51, 0.056, 0),
            up,
            shade.clone().lerp(light, 0.27 + 0.35 * t),
            0.025,
          );
      }
    }
  } else if (bare) {
    for (let j = 0; j < 9; j++) {
      const a = phase + j * 2.4 + 0.46 * rand(j),
        t = j / 9,
        base = trunk(0.23 + 0.69 * t);
      const reach = (0.92 - 0.49 * t) * (0.55 + 0.57 * rand(j + 17));
      const elbow = base.clone().add(radial(a, reach, birch ? 0.21 : 0.09 + 0.34 * rand(j)));
      const tip = elbow
        .clone()
        .add(radial(a + 0.75 * (rand(j + 56) - 0.5), reach * 0.59, 0.29 + 0.36 * rand(j)));
      branch(base, elbow, (birch ? 0.057 : 0.089) - 0.024 * t, 0.037);
      branch(elbow, tip, 0.039, birch ? 0.012 : 0.024);

      if (birch || j % 3)
        branch(
          elbow,
          elbow.clone().add(radial(a - 0.74, 0.19 + 0.23 * rand(j + 9), 0.31)),
          0.026,
          0.008,
        );

      if (birch)
        for (const side of [-1, 1])
          branch(
            tip,
            tip
              .clone()
              .add(radial(a + 0.72 * side, 0.16 + 0.13 * rand(j + 3), 0.22 + 0.18 * rand(j))),
            0.013,
            0.004,
          );
    }
  } else {
    const foliageTips: {
      root: THREE.Vector3;
      angle: number;
      drop: number;
      ink: THREE.Color;
      length: number;
    }[] = [];

    let sprayIndex = 0;

    function spray(
      root: THREE.Vector3,
      angle: number,
      length: number,
      breadth: number,
      rise: number,
      depth: number,
    ) {
      const id = ++sprayIndex;
      const sides = 24;
      const phaseOffset = rand(id + 571) * Math.PI * 2;
      const forward = radial(angle, 1, 0);
      const side = radial(angle + Math.PI / 2, 1, 0);
      const crest = root.clone().addScaledVector(forward, length * 0.44);
      crest.y += rise * 0.48 + depth;

      const level = THREE.MathUtils.clamp((crest.y - 0.5) / 3.2, 0, 1);
      const ink = shade.clone().lerp(light, 0.04 + 0.6 * level + 0.22 * (rand(id + 61) - 0.5));
      const normal = v(crest.x * 0.56, 0.85, crest.z * 0.56).normalize();
      const top = vertex(crest, normal, ink.clone().multiplyScalar(1.06));
      const underside = crest.clone();
      underside.y -= depth * 1.28;

      const bottom = vertex(underside, up, ink.clone().multiplyScalar(0.77));
      const ring = positions.length / 3;

      for (let i = 0; i < sides; i++) {
        const a = (i * 2 * Math.PI) / sides;
        const edge =
          0.94 + 0.075 * Math.sin(3 * a + phaseOffset) + 0.043 * Math.cos(5 * a - phaseOffset);
        const front = 0.44 + 0.44 * Math.cos(a) * edge;
        const across = Math.sin(a) * breadth * 0.82 * edge * (0.99 - 0.29 * front);
        const rim = root
          .clone()
          .addScaledVector(forward, length * front)
          .addScaledVector(side, across);

        rim.y +=
          rise * front +
          depth *
            (0.54 * Math.sin(Math.PI * front) -
              0.17 * Math.abs(Math.sin(a)) +
              0.17 * Math.sin(3 * a + phaseOffset));

        const slope = forward
          .clone()
          .multiplyScalar(Math.cos(a) * 0.48)
          .addScaledVector(side, 0.57 * Math.sin(a))
          .add(normal)
          .normalize();

        const mid = crest.clone().lerp(rim, 0.74);
        mid.y += depth * 0.22;
        vertex(mid, slope, ink.clone().multiplyScalar(0.95 + 0.08 * Math.sin(3 * a + phaseOffset)));
        vertex(rim, slope, ink.clone().multiplyScalar(0.85 + 0.14 * front));
        const lip = rim.clone().lerp(underside, 0.17);
        lip.y -= depth * 0.16;
        vertex(lip, slope, ink.clone().multiplyScalar(0.82 + 0.09 * front));

        if (front > 0.13) {
          const key = id * 113 + i;
          const dir = angle + Math.atan2(Math.sin(a) * 0.93, Math.cos(a) * 0.76 + 0.42);
          const tuft = 0.095 + Math.min(0.14, breadth * 0.31);
          const start = rim.clone().lerp(mid, 0.24 + 0.31 * rand(key + 5));

          for (let n = 0; n < 3; n++) {
            const bearing = dir + (rand(key * 3 + n) - 0.5) * 1.32;
            const root = start.clone().lerp(rim, 0.15 + 0.76 * rand(key + n + 17));
            const length = tuft * (0.52 + 0.62 * rand(key + n + 9));
            const drop =
              length *
              ((willow ? -0.67 : conifer ? -0.39 : -0.14) + 0.73 * (rand(key + n + 31) - 0.5));

            foliageTips.push({
              root,
              angle: bearing,
              drop,
              length,
              ink: ink.clone().multiplyScalar(0.82 + 0.29 * rand(key + n + 53)),
            });
          }
        }
      }

      for (let i = 0; i < sides; i++) {
        const a = ring + 3 * i,
          b = ring + 3 * ((i + 1) % sides);
        faces.push(
          top,
          b,
          a,
          a,
          b,
          b + 1,
          a,
          b + 1,
          a + 1,
          a + 1,
          b + 1,
          b + 2,
          a + 1,
          b + 2,
          a + 2,
          bottom,
          a + 2,
          b + 2,
        );
      }
    }

    if (conifer) {
      const tiers = kind === 5 ? 7 : 6;

      for (let tier = 0; tier < tiers; tier++) {
        const t = tier / tiers,
          n = 7 - Math.floor(t * 3);
        const base = trunk(0.2 + 0.79 * t);

        for (let i = 0; i < n; i++) {
          const key = tier * 11 + i;
          const a = phase + (i * 2 * Math.PI) / n + tier * 1.37 + 0.32 * rand(key);
          const reach = (1.22 - 0.99 * t) * (0.78 + 0.35 * rand(key + 72));
          const fork = base.clone().add(radial(a, reach * 0.48, -0.13 * reach));
          branch(base, fork, 0.045 * (1 - 0.6 * t), 0.017);

          for (let j = -1; j <= 1; j++) {
            const start = base.clone().lerp(fork, j === 0 ? 0.12 : 0.76);
            spray(
              start,
              a + j * 0.6,
              reach * (j === 0 ? 1.1 : 0.69),
              reach * (j === 0 ? 0.34 : 0.25),
              -reach * (0.2 + 0.17 * rand(key + j + 59)),
              0.12 + 0.16 * reach,
            );
          }
        }
      }

      for (let i = 0; i < 4; i++)
        spray(
          trunk(0.846 + 0.014 * i),
          phase + i * 2.4,
          0.26 - 0.035 * i,
          0.15 - 0.014 * i,
          0.3 + 0.065 * i,
          0.12,
        );
    } else {
      const limbs = birch ? 11 : willow ? 10 : 12;
      const breadth = birch ? 0.86 : willow ? 1.5 : kind === 4 ? 1.24 : 1.43;
      const spread = breadth * (0.88 + 0.2 * rand(14));

      for (let i = 0; i < limbs; i++) {
        const t = i / (limbs - 1),
          a = phase + i * 2.39996 + 0.48 * (rand(i + 12) - 0.5);
        const base = trunk(0.34 + 0.64 * t);
        const reach =
          spread *
          (0.21 + 0.77 * Math.sin((0.16 + 0.8 * t) * Math.PI)) *
          (0.8 + 0.38 * rand(i + 85));
        const fork = base.clone().add(radial(a, reach * 0.41, 0.26 + 0.23 * rand(i + 107)));
        const bend = a + 0.48 * (rand(i + 16) - 0.5);
        const elbow = fork.clone().add(radial(bend, reach * 0.29, birch ? 0.38 : 0.22));
        branch(base, fork, foot * (0.5 - 0.2 * t), 0.045);
        branch(fork, elbow, 0.046, 0.024);

        const size =
          (birch ? 0.7 : willow ? 0.94 : 1.0) * (0.81 + 0.26 * rand(i + 7)) * (1 - 0.13 * t);

        for (let j = -1; j <= 1; j++) {
          const dir = bend + j * (0.68 + 0.24 * rand(i + 83)),
            start = j === 0 ? elbow : fork;
          const tip = start
            .clone()
            .add(radial(dir, reach * (j === 0 ? 0.3 : 0.42), 0.22 + 0.22 * rand(i * 7 + j)));
          branch(start, tip, 0.033, 0.012);
          spray(start, dir, size * 0.93, size * 0.38, 0.4 * size, size * 0.3);

          const fall = willow ? -0.42 : birch ? 0.21 : kind === 4 ? 0.04 : -0.16;
          spray(
            tip,
            dir + 0.27 * (rand(i * 8 + j) - 0.5),
            size * (willow ? 0.79 : 0.71),
            size * (willow ? 0.42 : 0.4),
            size * (fall + 0.26 * (rand(i + j + 33) - 0.5)),
            size * (birch ? 0.25 : 0.37),
          );

          if (willow) {
            const outer = tip.clone().add(radial(dir, 0.37 * size, -0.07));
            spray(
              outer,
              dir + 0.53 * (j || 1),
              size * 0.48,
              size * 0.23,
              -size * (0.32 + 0.22 * rand(i + 58)),
              size * 0.145,
            );
          }
        }
      }

      for (let j = 0; j < 5; j++) {
        const a = phase + j * 2.4;
        spray(
          trunk(0.88 + 0.03 * j),
          a,
          (birch ? 0.37 : 0.54) + 0.16 * rand(j + 82),
          birch ? 0.24 : 0.38,
          (birch ? 0.84 : 0.57) + 0.18 * rand(j + 36),
          birch ? 0.19 : 0.26,
        );
      }
    }

    for (let pass = 0; pass < 2; pass++) {
      for (let i = pass; i < foliageTips.length; i += 2) {
        const { root, angle, drop, length, ink } = foliageTips[i];
        const dir = radial(angle, length, drop);
        const across = radial(angle + Math.PI / 2, length * (conifer ? 0.18 : 0.27), 0);
        const n = radial(angle, 0.29, 1).normalize(),
          k = vertex(root, n, ink);
        const middle = root.clone().addScaledVector(dir, 0.47);
        middle.y += 0.08 * length;

        const shoulder = root.clone().addScaledVector(dir, 0.76);
        vertex(middle.clone().add(across), n, ink);
        vertex(shoulder.clone().addScaledVector(across, 0.63), n, ink);
        vertex(root.clone().add(dir), n, ink.clone().multiplyScalar(1.05));
        vertex(shoulder.addScaledVector(across, -0.52), n, ink);
        vertex(middle.sub(across), n, ink);
        faces.push(k, k + 1, k + 2, k, k + 2, k + 3, k, k + 3, k + 4, k, k + 4, k + 5);
      }

      if (pass === 0) distantLeafIndices = faces.length;
    }
  }

  if (positions.length) {
    const canopy = new THREE.BufferGeometry();
    canopy.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    canopy.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    canopy.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    if (distantLeafIndices)
      canopy.setAttribute(
        'crownPaint',
        new THREE.BufferAttribute(new Float32Array(positions.length / 3).fill(1), 1),
      );
    canopy.setIndex(faces);
    parts.push(canopy);
  }

  for (const part of parts) {
    if (!part.hasAttribute('crownPaint'))
      part.setAttribute(
        'crownPaint',
        new THREE.BufferAttribute(new Float32Array(part.attributes.position.count), 1),
      );
  }

  const geometry = mergeGeometries(parts)!;
  geometry.name = treeSpecies[kind];
  if (distantLeafIndices)
    geometry.userData.distantIndexCount = geometry.index!.count - faces.length + distantLeafIndices;
  parts.forEach((part) => part.dispose());

  return geometry;
}

export function addWoodland(
  group: THREE.Group,
  trees: { x: number; z: number; sapling?: boolean; orchard?: boolean }[],
  region: NonNullable<LevelData['region']>,
  seed: number,
  heightAt: (x: number, z: number) => number,
  bankDistance: (x: number, z: number) => number,
  time: { value: number },
  conditions: GroundConditions,
) {
  const palette = {
    winter: [5, 5, 5, 6],
    lava: [7],
    desert: [8],
    mountains: [3, 3, 2],
    falls: [0, 0, 3, 3, 1, 2],
    forest: [0, 0, 0, 1, 2, 2, 3, 4],
  }[region];

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    side: THREE.DoubleSide,
  });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const sway = `
    vec2 crownWind = vec2(dot(normalize(instanceMatrix[0].xz), canopyWind.xy),
                          dot(normalize(instanceMatrix[2].xz), canopyWind.xy));
    float crownSway = .0035 * sin(breeze * .94 + instanceMatrix[3].x * .48);
    crownSway +=
        .008 * canopyWind.z *
        (.65 + .35 * sin(breeze * 2.4 - dot(instanceMatrix[3].xz, canopyWind.xy) * .37));
    transformed.xz += crownWind * position.y * position.y * crownSway;
  `;
  material.shadowSide = THREE.DoubleSide;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = time;
    shader.uniforms.canopyWind = conditions.wind;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;',
    );

    shader.fragmentShader =
      `
        varying vec3 crownPosition;
        varying float paintedCrown;

        float leafDab(vec2 uv) {
          vec2 cell = floor(uv);
          vec3 hash = fract(cell.xyx * vec3(.1031, .11369, .13787));
          hash += dot(hash, hash.yzx + 19.19);
          vec2 jitter = fract((hash.xx + hash.yz) * hash.zy);
          vec2 p = fract(uv) - .5 - (jitter - .5) * .37;
          p.x += p.y * (jitter.y - .48) * 1.6;
          return (jitter.x - .37) * (1. - smoothstep(.17, .41, length(p * vec2(1.54, .67))));
        }
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
          #include <color_fragment>
          if (paintedCrown > .5) {
            vec2 loc = vec2(crownPosition.x * .83 + crownPosition.z * .56,
                            crownPosition.y - .47 * crownPosition.z + .27 * crownPosition.x);
            float brush =
                leafDab(loc * 4.7 + .31) * (1. - smoothstep(.25, .84, length(fwidth(loc * 4.7))));
            float dab = leafDab(loc * 10.) + .46 * leafDab(crownPosition.xz * 10.7 + .39);
            diffuseColor.rgb *=
                1. + brush * .42 +
                dab * .36 * (1. - smoothstep(.22, .76, length(fwidth(loc * 10.))));
          }
        `,
      );

    shader.vertexShader =
      `
        uniform float breeze;
        uniform vec3 canopyWind;
        varying vec3 crownPosition;
        varying float paintedCrown;
        attribute float crownPaint;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ncrownPosition=position;paintedCrown=crownPaint;' + sway,
      );
  };

  conditions.vegetation(material, 'g');
  conditions.vegetation(depth, 'g');
  const geometries = new Map<number, THREE.BufferGeometry>();
  const batches = new Map<string, { key: number; placements: THREE.Matrix4[] }>();
  const instance = new THREE.Object3D();

  for (const { x, z, sapling, orchard } of trees) {
    const noise = wave(x * 1.3 + z * 1.7 + (seed % 911));
    const floodplain = (region === 'forest' || region === 'falls') && bankDistance(x, z) > -4.2;
    const species = orchard
      ? 0
      : floodplain && noise < 0.66
        ? 1
        : palette[Math.floor(noise * palette.length)];
    const key = species * 3 + Math.floor(wave(z - x) * 3);
    const chunk = key + '/' + Math.floor(x / 25) + '/' + Math.floor(z / 25);
    const batch = batches.get(chunk) ?? { key, placements: [] };
    batches.set(chunk, batch);

    const grove = soilNoise(x * 0.113, z * 0.113, seed + 46);
    const age = wave(0.87 * x + 1.23 * z + (seed % 137));
    const scale = (sapling ? 0.35 + 0.31 * age : 0.64 + 0.76 * age) * (0.8 + 0.38 * grove);
    const breadth =
      (species === 0 ? 1.17 : species === 2 ? 0.79 : 1) *
      (0.79 + 0.37 * age) *
      (region === 'falls' ? 1.32 : 1);
    instance.position.set(x, heightAt(x, z) - 0.06, z);
    instance.rotation.set(
      0.035 * Math.sin(z),
      wave(x * 2.71 - z * 0.93) * Math.PI * 2,
      0.045 * Math.cos(x),
    );
    instance.scale.set(
      scale * breadth * (0.77 + 0.46 * noise),
      scale * (0.82 + 0.33 * wave(x)),
      scale * breadth,
    );
    if (orchard) instance.scale.set(0.84 + 0.1 * age, 0.58 + 0.08 * age, 0.82 + 0.12 * age);
    instance.updateMatrix();
    batch.placements.push(instance.matrix.clone());
  }

  const meshes: THREE.InstancedMesh[] = [];
  const distantCanopies = new Map<number, THREE.BufferGeometry>();

  for (const { key, placements } of batches.values()) {
    let geometry = geometries.get(key);
    if (!geometry) {
      geometry = treeGeometry(Math.floor(key / 3), key % 3);
      geometries.set(key, geometry);
    }
    const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
    const tint = new THREE.Color();

    placements.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      const [x, , z] = matrix.elements.slice(12, 15);
      const grove = soilNoise(x * 0.13, z * 0.13, seed + 46);
      tint.setRGB(0.77 + 0.24 * grove, 0.85 + 0.14 * grove, 0.94 - 0.11 * grove);
      if (region === 'falls') tint.multiplyScalar(0.76);
      mesh.setColorAt(i, tint);
    });

    mesh.castShadow = mesh.receiveShadow = true;
    meshes.push(mesh);
    const distantIndexCount: number | undefined = geometry.userData.distantIndexCount;
    if (distantIndexCount === undefined) {
      mesh.customDepthMaterial = depth;
      group.add(mesh);
      continue;
    }

    let distant = distantCanopies.get(key);
    if (!distant) {
      distant = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(geometry.attributes))
        distant.setAttribute(name, attribute);
      distant.setIndex(geometry.index);
      distant.setDrawRange(0, distantIndexCount);
      distantCanopies.set(key, distant);
    }

    mesh.computeBoundingSphere();
    const far = new THREE.InstancedMesh(distant, material, 0);
    far.count = mesh.count;
    far.instanceMatrix = mesh.instanceMatrix;
    far.instanceColor = mesh.instanceColor;
    far.boundingSphere = mesh.boundingSphere;
    mesh.castShadow = false;
    far.receiveShadow = true;

    const caster = new THREE.InstancedMesh(distant, material, 0);
    caster.count = mesh.count;
    caster.instanceMatrix = mesh.instanceMatrix;
    caster.boundingSphere = mesh.boundingSphere;
    caster.layers.set(SHADOW_ONLY_LAYER);
    caster.castShadow = true;
    caster.customDepthMaterial = depth;
    group.add(caster);

    const lod = new THREE.LOD();
    lod.position.copy(mesh.boundingSphere!.center);
    mesh.position.copy(lod.position).negate();
    far.position.copy(mesh.position);
    lod.addLevel(mesh, 0);
    lod.addLevel(far, 49, 0.12);
    group.add(lod);
    meshes.push(far, caster);
  }

  return {
    dispose() {
      meshes.forEach((m) => m.dispose());
      geometries.forEach((g) => g.dispose());
      distantCanopies.forEach((g) => g.dispose());
      material.dispose();
      depth.dispose();
    },
  };
}
