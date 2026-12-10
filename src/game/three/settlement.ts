// Build the village scenery and animate smoke from the chimneys.

import * as THREE from 'three';
import { streetFacing } from '../villageFrontage';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LevelData } from '../types';
import type { MaterialBank } from './materials';
import type { ArchitecturePaint } from './architecturePaint';
import { paintMaterial } from './paintedMaterial';
import { batchStaticParts } from './modelGeometry';
import { sweptRoof } from './architectureForms';
import { houseRoll } from './villageHouse';

export function deadfallMesh(mats: MaterialBank) {
  const group = new THREE.Group();
  const wood = mats.timber;

  for (let n = 0; n < 4; n++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.9 - n * 0.12, 9), wood);
    log.position.set(0, 0.18 + (n % 2) * 0.17, (n - 1.5) * 0.31);
    log.rotation.set(0.18 * n, 0.24 * n, Math.PI / 2 - 0.08 * n);
    log.castShadow = true;
    group.add(log);
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.06, 0.54, 6), wood);
    limb.position.copy(log.position).add(new THREE.Vector3(0.3, 0.17, 0.13));
    limb.rotation.z = -0.6;
    group.add(limb);
  }

  return group;
}

export function buildSettlement(
  level: Pick<LevelData, 'width' | 'tiles' | 'villagePlots' | 'landscapeSeed'>,
  heightAt: (x: number, z: number) => number,
  modularPlots: ReadonlySet<number>,
  architecture: ArchitecturePaint,
) {
  const group = new THREE.Group();
  const palette = [
    0xb5a68d, 0xdfccb0, 0x705642, 0x646a76, 0xa46e56, 0x50483d, 0xf5cf92, 0xc1ab80, 0x819376,
  ];

  const finishes = [
    'stone',
    'plaster',
    'wood',
    'roof',
    'roof',
    'wood',
    'plaster',
    'cloth',
    'cloth',
  ] as const;

  const materials = palette.map((color, i) => {
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.86,
      emissive: i === 6 ? 0xffaa5f : 0,
      emissiveIntensity: 0.65,
    });

    if (i === 0 || i === 3 || i === 4)
      return architecture.apply(material, i === 0 ? 'stone' : 'slate');
    return paintMaterial(material, finishes[i]);
  });

  const parts = materials.map(() => [] as THREE.BufferGeometry[]);
  const transform = new THREE.Object3D();
  const local = new THREE.Object3D();
  const chimneys: THREE.Vector3[] = [];
  const rotors: THREE.Group[] = [];

  const add = (
    geo: THREE.BufferGeometry,
    mat: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    local.position.set(x, y, z);
    local.rotation.set(rx, ry, rz);
    local.updateMatrix();
    geo.applyMatrix4(local.matrix).applyMatrix4(transform.matrix);
    parts[mat].push(geo);
  };

  const box = (
    mat: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
  ) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, 0, 0, angle);

  level.tiles.forEach((tile, id) => {
    if (tile !== 'village' || modularPlots?.has(id)) return;
    const x = (id % level.width) * 2 + 1;
    const z = Math.floor(id / level.width) * 2 + 1;
    const plot = level.villagePlots?.[id];
    const mill = plot ? plot.kind === 'mill' : id % 5 === 0;
    const hall = plot?.kind === 'hall';
    const roll = (salt: number) => houseRoll(level.landscapeSeed ?? 59, id, salt);
    const wallHeight = mill ? 1.44 + 0.47 * roll(1) : hall ? 1.65 : 1.06 + (id % 3) * 0.14;
    const facing = plot?.facing ?? streetFacing(level, id);
    transform.position.set(x, heightAt(x, z), z);
    transform.rotation.y = facing;

    const scale = hall ? 1 : 0.78 + 0.18 * roll(2);
    transform.scale.set(scale, 0.86 + 0.22 * roll(3), scale * (0.91 + 0.13 * roll(4)));
    transform.updateMatrix();
    if (plot?.kind === 'market') {
      for (const side of [-1, 1])
        for (const end of [-1, 1]) {
          box(2, side * 0.79, 0.68, end * 0.48, 0.069, 1.36, 0.069);
          box(0, side * 0.79, 0.07, end * 0.48, 0.16, 0.14, 0.16);
        }

      for (const side of [-1, 1]) box(2, side * 0.79, 1.44, 0, 0.08, 0.08, 1.2);
      box(2, 0, 1.61, 0, 1.85, 0.08, 0.08);
      box(2, 0, 0.4, -0.16, 1.52, 0.12, 0.5);
      for (const side of [-1, 1]) box(2, side * 0.65, 0.21, -0.16, 0.11, 0.42, 0.4);
      const strips = roll(5) < 0.5 ? 7 : 9;
      const stripWidth = 1.86 / strips;
      const stripe = roll(6) < 0.4 ? 4 : 8;

      for (let j = 0; j < strips; j++) {
        const x = (j - (strips - 1) / 2) * stripWidth,
          cloth = j % 2 ? 7 : stripe;

        for (const end of [-1, 1]) {
          add(
            new THREE.BoxGeometry(stripWidth + 0.004, 0.032, 0.53),
            cloth,
            x,
            1.56,
            end * 0.24,
            end * 0.28,
          );

          add(
            new THREE.BoxGeometry(stripWidth + 0.004, 0.032, 0.3),
            cloth,
            x,
            1.43,
            end * 0.6,
            end * 0.52,
          );

          box(cloth, x, 1.32, end * 0.72, stripWidth, 0.15 + (j % 2) * 0.035, 0.041);
        }

        if (j % 2 === 0)
          add(new THREE.SphereGeometry(0.1, 8, 5), j % 4 === 0 ? 4 : 7, x * 0.74, 0.5, -0.17);
      }

      return;
    }

    if (!plot && !mill && id % 3 === 1) {
      box(2, 0, 0.35, 0.16, 1.52, 0.7, 0.89);

      for (const side of [-1, 1]) {
        box(2, side * 0.76, 0.83, 0.53, 0.07, 1.65, 0.07);
        box(2, side * 0.76, 0.83, -0.53, 0.07, 1.65, 0.07);
      }

      for (let j = 0; j < 7; j++) box(j % 2 ? 4 : 7, (j - 3) * 0.25, 1.67, 0, 0.25, 0.09, 1.42);
      for (let j = 0; j < 4; j++)
        add(new THREE.SphereGeometry(0.14, 8, 6), j % 2 ? 4 : 7, (j - 1.5) * 0.3, 0.81, 0.21);
      return;
    }

    if (plot?.kind === 'granary' || (!plot && !mill && id % 3 === 2)) {
      add(new THREE.CylinderGeometry(0.78, 0.87, 1.12, 14), 2, 0, 0.83, 0);
      const courses = 4 + Math.floor(3 * roll(7)),
        pitch = 0.14 + 0.045 * roll(8);

      for (let tier = 0; tier < courses; tier++) {
        const radius = 1.03 - (tier * 0.97) / courses;
        add(
          new THREE.CylinderGeometry(
            Math.max(0.03, radius - 1.16 / courses),
            radius,
            pitch + 0.044,
            14,
          ),
          7,
          0,
          1.47 + tier * pitch,
          0,
        );
      }

      for (let n = 0; n < 14; n++) {
        const angle = (n * Math.PI) / 7;
        add(
          new THREE.BoxGeometry(0.035, 0.98, 0.03),
          5,
          Math.sin(angle) * 0.83,
          0.84,
          Math.cos(angle) * 0.83,
          0,
          angle,
        );
      }

      for (const side of [-1, 1])
        for (const end of [-1, 1]) box(0, side * 0.46, 0.17, end * 0.46, 0.28, 0.34, 0.28);
      for (const y of [0.51, 1.18])
        add(new THREE.CylinderGeometry(0.84, 0.84, 0.065, 14), 5, 0, y, 0);
      box(5, 0, 0.77, 0.813, 0.39, 0.64, 0.06);
      box(2, 0, 0.78, 0.854, 0.31, 0.55, 0.032);
      for (const y of [0.59, 0.96]) box(5, 0, y, 0.88, 0.32, 0.039, 0.026);
      for (let n = 0; n < 3; n++) box(0, 0, 0.31 - n * 0.105, 0.93 + n * 0.16, 0.49, 0.15, 0.24);

      return;
    }

    box(0, 0, -0.19, 0, 1.82, 0.89, 1.73);
    box(1, 0, wallHeight / 2 + 0.13, 0, 1.62, wallHeight, 1.48);

    for (const side of [-1, 1]) {
      box(2, side * 0.77, wallHeight / 2 + 0.15, 0.75, 0.1, wallHeight, 0.11);
      box(2, side * 0.77, wallHeight / 2 + 0.15, -0.75, 0.1, wallHeight, 0.11);
      box(2, side * 0.81, wallHeight * 0.72, 0, 0.08, 0.105, 1.48);
      box(5, side * 0.832, wallHeight * 0.49, 0.19, 0.055, 0.38, 0.31);
      box(6, side * 0.865, wallHeight * 0.49, 0.19, 0.022, 0.28, 0.22);
      box(2, side * 0.882, wallHeight * 0.49, 0.19, 0.017, 0.29, 0.03);
      box(2, side * 0.882, wallHeight * 0.49, 0.19, 0.017, 0.032, 0.23);
      box(5, side * 0.42, wallHeight * 0.6, -0.76, 0.29, 0.38, 0.045);
      box(6, side * 0.42, wallHeight * 0.6, -0.788, 0.19, 0.28, 0.025);
      box(2, side * 0.42, wallHeight * 0.6, -0.805, 0.031, 0.29, 0.02);
      box(2, side * 0.57, wallHeight * 0.73, 0.755, 0.07, 0.53, 0.07, -side * 0.59);
      box(5, side * 0.51, 0.79, 0.77, 0.33, 0.44, 0.06);
      box(6, side * 0.51, 0.79, 0.81, 0.24, 0.33, 0.04);
      box(2, side * 0.51, 0.79, 0.84, 0.035, 0.34, 0.025);
      box(2, side * 0.51, 0.78, 0.84, 0.26, 0.035, 0.025);
    }

    box(2, 0, wallHeight + 0.1, 0, 1.71, 0.13, 1.57);
    box(5, 0, 0.54, 0.775, 0.41, 0.76, 0.07);
    box(7, 0, 0.14, 0.86, 0.52, 0.16, 0.22);
    const roof = mill || hall || id % 3 === 0 ? 4 : 3;
    const shape = new THREE.Shape().moveTo(-0.88, 0).lineTo(0.88, 0).lineTo(0, 0.76).closePath();

    add(
      new THREE.ExtrudeGeometry(shape, { depth: 1.61, bevelEnabled: false }).translate(
        0,
        0,
        -0.805,
      ),
      1,
      0,
      wallHeight + 0.15,
      0,
    );

    add(sweptRoof(2.04, 1.88, 0.84), roof, 0, wallHeight + 0.18, 0);
    box(0, 0.56, wallHeight + 0.74, -0.37, 0.27, 0.84, 0.29);
    box(7, 0.56, wallHeight + 1.18, -0.37, 0.33, 0.09, 0.35);
    chimneys.push(new THREE.Vector3(0.56, wallHeight + 1.23, -0.37).applyMatrix4(transform.matrix));

    if (mill) {
      const rotor = new THREE.Group();
      const bank = plot?.waterwheelFacing;
      if (bank === undefined) {
        rotor.position.copy(
          new THREE.Vector3(0, wallHeight + 0.06, 0.98).applyMatrix4(transform.matrix),
        );
      } else {
        rotor.position.set(
          x + Math.sin(bank) * 1.03,
          transform.position.y + 0.45,
          z + Math.cos(bank) * 1.03,
        );
      }

      rotor.rotation.y = bank ?? transform.rotation.y;
      rotor.scale.copy(transform.scale);
      const wheel = new THREE.Group();
      rotor.add(wheel);
      group.add(rotor);
      rotors.push(wheel);

      if (bank !== undefined) {
        for (const side of [-0.14, 0.14]) {
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.67, 0.052, 5, 16), materials[2]);
          rim.position.z = side;
          wheel.add(rim);
        }

        for (let n = 0; n < 10; n++) {
          const angle = (n * Math.PI) / 5;
          const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.07, 0.4), materials[2]);
          paddle.position.set(-0.68 * Math.sin(angle), 0.68 * Math.cos(angle), 0);
          paddle.rotation.z = angle;
          wheel.add(paddle);

          if (n < 5) {
            const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.31, 0.09), materials[5]);
            spoke.rotation.z = angle;
            wheel.add(spoke);
          }
        }

        batchStaticParts(wheel, new Set());
        return;
      }

      for (let n = 0; n < 4; n++) {
        const arm = new THREE.Group();
        arm.rotation.z = (n * Math.PI) / 2;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.065, 1.25, 0.07), materials[2]);
        beam.position.y = 0.625;
        const sail = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.74, 0.045), materials[7]);
        sail.position.set(0.108, 0.87, 0.05);
        arm.add(beam, sail);

        for (let n = 0; n < 3; n++) {
          const batten = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.023, 0.025), materials[2]);
          batten.position.set(0.108, 0.56 + n * 0.29, 0.086);
          arm.add(batten);
        }

        batchStaticParts(arm, new Set());
        wheel.add(arm);
      }
    }
  });

  parts.forEach((geometries, i) => {
    if (!geometries.length) return;
    const flat = geometries.map((g) => (g.index ? g.toNonIndexed() : g));
    const geometry = mergeGeometries(flat)!;
    for (const g of new Set([...geometries, ...flat])) g.dispose();
    const mesh = new THREE.Mesh(geometry, materials[i]);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  });

  const smokeGeo = new THREE.BufferGeometry();
  const origins = new Float32Array(chimneys.length * 5 * 3);
  chimneys.forEach((v, i) => {
    for (let n = 0; n < 5; n++) v.toArray(origins, (i * 5 + n) * 3);
  });
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(origins, 3));

  const smokeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      uniform float time;
      varying float age;

      void main() {
        age = fract(time * .19 + float(gl_VertexID) * .2 + position.x * .27);
        vec3 p = position;
        p.y += age * 1.8;
        p.x += age * age * .95;
        p.z += sin(age * 4. + position.z) * age * .15;
        vec4 v = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * v;
        gl_PointSize = clamp((2. + age * 7.) * 25. / -v.z, 1., 18.);
      }
    `,
    fragmentShader: `
      varying float age;

      void main() {
        float a = 1. - smoothstep(.04, .5, length(gl_PointCoord - .5));
        gl_FragColor = vec4(.71, .73, .71, a * (1. - age) * .24);
      }
    `,
  });

  group.add(new THREE.Points(smokeGeo, smokeMat));
  return {
    group,
    animate: (t: number) => {
      smokeMat.uniforms.time.value = t;
      rotors.forEach((r, i) => {
        r.rotation.z = t * 0.52 + i;
      });
    },
    dispose: () => {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      smokeMat.dispose();
      smokeGeo.dispose();
      materials.forEach((m) => m.dispose());
    },
  };
}
