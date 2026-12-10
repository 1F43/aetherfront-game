// Shape branches and leaves for each variety of scrub.

import * as THREE from 'three';
import type { LevelData } from '../types';

const foliage = {
  forest: ['#233f39', '#40774d', '#a4b976'],
  falls: ['#264c48', '#43816b', '#a8c59b'],
  mountains: ['#43594f', '#778766', '#b3b78a'],
  winter: ['#536468', '#758c85', '#d1dbce'],
  desert: ['#686446', '#939368', '#b6b38a'],
  lava: ['#4c4740', '#726d58', '#989075'],
};

export const shrubNames = [
  'Hillside scrub',
  'Trailing bramble',
  'Twiggy heath',
  'Creeping groundcover',
] as const;

export type ShrubSite = { x: number; z: number; size: number; color: THREE.Color };
export const shrubPatches = {
  forest: ['#637b50', '#829563', '#9d995d', '#a98358', '#719483'],
  falls: ['#486d53', '#678674', '#8a975f', '#917a58', '#68938c'],
  mountains: ['#66725b', '#899479', '#9c995f', '#a48261', '#78938b'],
  desert: ['#85815e', '#a69b73', '#b5a565', '#b78964', '#8f9a82'],
  winter: ['#75847f', '#8a9d93', '#a4aaa2', '#998e85', '#789398'],
  lava: ['#665d51', '#7a775c', '#918360', '#936f54', '#748077'],
};

export function shrubPigments(region: NonNullable<LevelData['region']>, form: number) {
  const [shade, green, light] = foliage[region].map((hex) => new THREE.Color(hex));
  if (region === 'forest' || region === 'falls') {
    if (form === 2) light.lerp(new THREE.Color('#c99e69'), 0.61);
    if (form === 1) green.lerp(new THREE.Color('#658f7f'), 0.7);
  }

  return [shade, green, light];
}

export function shrubGeometry(region: NonNullable<LevelData['region']>, variant: number) {
  const form = variant % shrubNames.length;
  const leafWidth = [0.32, 0.28, 0.15, 0.4][form];
  const [shade, green, light] = shrubPigments(region, form);
  const bark = new THREE.Color('#675b42');
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const hash = (n: number) =>
    THREE.MathUtils.euclideanModulo(Math.sin(n * 41.31 + variant * 2.37 + 0.92) * 9837.7, 1);

  const vertex = (point: THREE.Vector3, ink: THREE.Color) => {
    const i = positions.length / 3;
    positions.push(point.x, point.y, point.z);
    colors.push(ink.r, ink.g, ink.b);
    return i;
  };

  const offset = (p: THREE.Vector3, a: number, r: number, h: number) =>
    new THREE.Vector3(p.x + r * Math.cos(a), p.y + h, p.z + r * Math.sin(a));

  function stem(start: THREE.Vector3, end: THREE.Vector3, width: number) {
    const k = positions.length / 3;

    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      vertex(offset(start, a, width, 0), bark);
      vertex(offset(end, a, width * 0.5, 0), bark);
    }

    for (let i = 0; i < 3; i++) {
      const a = k + 2 * i,
        b = k + 2 * ((i + 1) % 3);
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }

  function leaf(
    base: THREE.Vector3,
    a: number,
    length: number,
    rise: number,
    pigment: THREE.Color,
  ) {
    const mid = offset(base, a, length * 0.52, rise * 0.65);
    const tip = offset(base, a, length, rise);
    const width = length * leafWidth;
    const k = vertex(base, pigment.clone().lerp(shade, 0.32));
    vertex(offset(mid, a + Math.PI / 2, width, -0.16 * width), pigment);
    vertex(offset(mid, a, 0, 0.41 * width), pigment.clone().lerp(light, 0.16));
    vertex(offset(mid, a - Math.PI / 2, width * 0.87, -0.23 * width), pigment);
    vertex(tip, pigment.clone().lerp(light, 0.18));
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3, k + 1, k + 4, k + 2, k + 2, k + 4, k + 3);
  }

  if (form === 0)
    for (let i = 0; i < 7 + (variant % 3); i++) {
      const a = i * 2.39996 + 0.65 * hash(i + 12),
        outer = i % 3 !== 0;
      const reach = (outer ? 0.66 : 0.3) + 0.35 * hash(i + 53);
      const height = (outer ? 0.5 : 0.89) + 0.32 * hash(i + 24);
      const root = new THREE.Vector3(0.13 * Math.cos(a), -0.06, 0.12 * Math.sin(a));
      const fork = offset(root, a, reach * 0.32, height * 0.44);
      stem(root, fork, 0.033);

      for (let j = 0; j < 3; j++) {
        const dir = a + (j - 1) * (0.68 + 0.23 * hash(i + 45));
        const end = offset(
          fork,
          dir,
          reach * (j === 1 ? 0.84 : 0.61),
          height * (j === 1 ? 0.65 : 0.39),
        );

        stem(fork, end, 0.022);
        const tone = shade.clone().lerp(green, 0.44 + 0.5 * hash(i * 7 + j));

        for (let pair = 0; pair < 5; pair++) {
          const t = 0.1 + pair * 0.2,
            base = fork.clone().lerp(end, t);
          const length = 0.21 + 0.14 * Math.sin(t * Math.PI) + 0.05 * hash(i * 24 + j * 7 + pair);
          const ink = tone.clone().lerp(light, 0.04 + 0.28 * t + 0.1 * hash(i + 8 * j));
          for (const side of [-1, 1])
            leaf(base, dir + side * (1.04 - 0.38 * t), length, 0.1 + 0.06 * t, ink);
        }

        leaf(end, dir, 0.23, 0.13, tone.clone().lerp(light, 0.58));
      }
    }
  else if (form === 1) {
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4 + hash(i);
      const reach = 0.63 + 0.69 * hash(i + 81);
      const arch = 0.35 + 0.36 * hash(i + 71);
      let last = new THREE.Vector3(0, -0.05, 0);

      for (let j = 1; j <= 6; j++) {
        const t = j / 6,
          dir = a + 0.44 * t * Math.sin(i);
        const tip = new THREE.Vector3(
          reach * t * Math.cos(dir),
          arch * Math.sin(2.8 * t),
          reach * t * Math.sin(dir),
        );
        stem(last, tip, 0.026 - 0.014 * t);

        const spur = dir + (j % 2 ? 1 : -1) * 0.91;
        const node = offset(tip, spur, 0.12, 0.07);
        stem(tip, node, 0.012);
        const ink = green.clone().lerp(light, 0.09 + 0.35 * Math.sin(t * Math.PI));
        for (let l = -1; l <= 1; l++)
          leaf(node, spur + l * 0.91, 0.22 + 0.055 * hash(j + l), 0.04 + 0.06 * hash(i + j), ink);
        last = tip;
      }
    }
  } else if (form === 2) {
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4 + 0.48 * hash(i),
        reach = 0.18 + 0.53 * hash(i + 63);
      const root = offset(new THREE.Vector3(), a, 0.17, -0.05);
      const tip = offset(root, a, reach, 0.5 + 0.55 * hash(i + 42));
      stem(root, tip, 0.021);

      for (let j = 0; j < 8; j++) {
        const t = 0.16 + 0.1 * j,
          dir = a + (j % 2 ? 1 : -1) * 1.13;
        const node = root.clone().lerp(tip, t);
        const end = offset(node, dir, 0.11 * (1 - t) + 0.05, 0.12);
        stem(node, end, 0.009);
        const ink = green.clone().lerp(light, 0.12 + 0.52 * t);
        leaf(node, dir, 0.17, 0.09, ink);
        leaf(end, dir - 0.62, 0.11, 0.12, ink);
        leaf(end, dir + 0.62, 0.1, 0.14, ink);
      }
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4 + hash(i),
        reach = 0.53 + 0.49 * hash(i + 41);
      const root = offset(new THREE.Vector3(), a, 0.12, -0.025);
      const end = offset(root, a, reach, 0.09 + 0.13 * hash(i + 18));
      stem(root, end, 0.018);

      for (let j = 0; j < 4; j++) {
        const node = root.clone().lerp(end, 0.19 + j * 0.25);
        const ink = green.clone().lerp(light, 0.13 + 0.28 * hash(i * 7 + j));
        for (let l = 0; l < 5; l++) {
          const dir = a + l * 1.26 + j;
          leaf(node, dir, 0.18 + 0.13 * hash(i + 2 * j + l), 0.1 + 0.09 * hash(i + j + l), ink);
        }
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.name = shrubNames[form];

  return g;
}
