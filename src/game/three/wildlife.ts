// Place and animate birds, fish and animals around the map.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_UNITS_PER_TILE as U } from '../constants';
import { regionFor } from '../generateRealm';
import type { GameSimulation, LevelData } from '../types';
import { riverLevel } from './river';

type Ground = (x: number, z: number) => number;
const turn = Math.PI * 2;

export function wildlifeModels(region: NonNullable<LevelData['region']>) {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const color = (ink: number, twoSided = false) => {
    const material = new THREE.MeshStandardMaterial({
      color: ink,
      roughness: 0.95,
      flatShading: true,
      side: twoSided ? THREE.DoubleSide : THREE.FrontSide,
    });

    materials.push(material);
    return material;
  };

  const makeGeometry = <T extends THREE.BufferGeometry>(geometry: T) => {
    geometries.push(geometry);
    return geometry;
  };

  const stone = makeGeometry(new THREE.SphereGeometry(1, 7, 5));
  const feather = makeGeometry(new THREE.BufferGeometry());
  feather.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0, 0, 0.11, 0.19, 0.02, 0.16, 0.43, -0.019, 0.035, 0.32, -0.024, -0.064, 0.16, -0.03,
        -0.085, 0, 0, -0.07, 0.16, 0.028, 0.017,
      ],
      3,
    ),
  );

  feather.setIndex([0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0, 6]);
  feather.computeVertexNormals();
  const fin = makeGeometry(new THREE.BufferGeometry());
  fin.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [0, 0, 0.035, 0, 0.075, -0.045, 0, 0.01, -0.018, 0, -0.06, -0.048],
      3,
    ),
  );

  fin.setIndex([0, 1, 2, 0, 2, 3]);
  fin.computeVertexNormals();
  const wingInk = color(
    region === 'winter' ? 0x646a79 : region === 'desert' || region === 'lava' ? 0x4d3e32 : 0x494c54,
    true,
  );
  const breast = color(region === 'winter' ? 0xe5e2db : 0xa89780);
  const bill = color(0xc89a59);

  const coat = color(
    region === 'winter'
      ? 0xdfdcd4
      : region === 'desert'
        ? 0xa78e67
        : region === 'lava'
          ? 0x665c50
          : 0x887258,
  );

  const pale = color(region === 'winter' ? 0xa8958e : 0xc8ad8a);
  const scales = color(region === 'mountains' ? 0x667e78 : 0x688978);
  const belly = color(0xa8aa85);
  const darkFin = color(0x526864, true);
  const eye = color(0x26231f);
  const finish = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    flatShading: true,
  });
  materials.push(finish);

  const bodies = new Map<string, THREE.Mesh>();

  function fitBody(root: THREE.Group, build: () => void) {
    let body = bodies.get(root.name);
    if (!body) {
      build();
      const pieces = root.children.map((child) => {
        const part = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
        part.updateMatrix();
        const geometry = part.geometry.clone().applyMatrix4(part.matrix);
        const colors = new Float32Array(geometry.getAttribute('position').count * 3);
        for (let i = 0; i < colors.length; i += 3) part.material.color.toArray(colors, i);
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        return geometry;
      });

      body = new THREE.Mesh(makeGeometry(mergeGeometries(pieces)), finish);
      pieces.forEach((piece) => piece.dispose());
      bodies.set(root.name, body);
      root.clear();
    }

    root.add(body.clone());
  }

  function shape(
    root: THREE.Group,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const mesh = new THREE.Mesh(stone, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    root.add(mesh);

    return mesh;
  }

  function bird() {
    const root = new THREE.Group();
    root.name = 'Bird';
    fitBody(root, () => {
      shape(root, breast, 0, 0, 0, 0.076, 0.069, 0.19);
      shape(root, wingInk, 0, 0.035, 0.15, 0.058, 0.057, 0.077);
      shape(root, bill, 0, 0.022, 0.224, 0.027, 0.019, 0.045);
      shape(root, wingInk, 0, -0.017, -0.191, 0.08, 0.024, 0.094);
    });

    const wings = [-1, 1].map((side) => {
      const hinge = new THREE.Group();
      hinge.position.x = side * 0.045;
      const wing = new THREE.Mesh(feather, wingInk);
      wing.scale.x = side;
      hinge.add(wing);
      root.add(hinge);

      return hinge;
    });

    return { root, wings };
  }

  function critter() {
    const root = new THREE.Group();
    const lizard = region === 'desert' || region === 'lava';
    root.name = lizard ? 'Lizard' : 'Hare';
    fitBody(root, () => {
      shape(
        root,
        coat,
        0,
        lizard ? 0.055 : 0.134,
        -0.025,
        lizard ? 0.054 : 0.102,
        lizard ? 0.037 : 0.112,
        lizard ? 0.168 : 0.155,
      );

      shape(root, coat, 0, lizard ? 0.075 : 0.201, 0.115, 0.072, lizard ? 0.045 : 0.075, 0.079);
      const tail = shape(
        root,
        lizard ? coat : pale,
        lizard ? 0.034 : 0,
        lizard ? 0.042 : 0.113,
        lizard ? -0.245 : -0.157,
        lizard ? 0.024 : 0.058,
        lizard ? 0.021 : 0.039,
        lizard ? 0.158 : 0.051,
      );

      if (lizard) tail.rotation.y = -0.28;

      for (const side of [-1, 1]) {
        shape(root, eye, 0.057 * side, lizard ? 0.095 : 0.219, 0.15, 0.011, 0.012, 0.012);
        const fore = shape(
          root,
          coat,
          0.07 * side,
          0.043,
          0.08,
          0.03,
          lizard ? 0.019 : 0.035,
          0.064,
        );

        const hind = shape(
          root,
          coat,
          0.08 * side,
          0.043,
          -0.086,
          0.039,
          lizard ? 0.022 : 0.047,
          0.079,
        );

        if (lizard) {
          fore.rotation.y = side * 0.67;
          hind.rotation.y = side * -0.74;
        }

        if (!lizard) {
          const ear = shape(root, coat, 0.04 * side, 0.328, 0.101, 0.027, 0.115, 0.026);
          ear.rotation.set(-0.23, 0, side * -0.15);
          const inner = shape(root, pale, 0.04 * side, 0.342, 0.125, 0.014, 0.079, 0.01);
          inner.rotation.copy(ear.rotation);
        }
      }
    });

    return { root, lizard };
  }

  function fish() {
    const root = new THREE.Group();
    root.name = 'River fish';
    fitBody(root, () => {
      shape(root, scales, 0, 0, 0, 0.056, 0.071, 0.205);
      shape(root, belly, 0, -0.025, 0.014, 0.049, 0.05, 0.167);
      for (const side of [-1, 1]) shape(root, eye, 0.041 * side, 0.019, 0.12, 0.012, 0.012, 0.015);
    });

    const dorsal = new THREE.Mesh(fin, darkFin);
    dorsal.position.set(0, 0.064, -0.015);
    dorsal.scale.set(1, 0.52, 1.06);
    root.add(dorsal);
    const tail = new THREE.Mesh(fin, darkFin);
    tail.position.z = -0.17;
    root.add(tail);

    return { root, tail };
  }

  return {
    bird,
    critter,
    fish,
    dispose() {
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
    },
  };
}

export function createWildlife(level: LevelData, groundAt: Ground) {
  const group = new THREE.Group();
  const { width, height, tiles } = level;
  const region = regionFor(level);
  const models = wildlifeModels(region);
  let seed = (level.landscapeSeed ?? 63) ^ 0x7525a97;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  const habitat = tiles
    .map((tile, id) => ({
      tile,
      x: ((id % width) + 0.5) * U,
      z: (Math.floor(id / width) + 0.5) * U,
      order: random(),
    }))
    .sort((a, b) => a.order - b.order);

  const at = (x: number, z: number) => {
    const col = Math.floor(x / U),
      row = Math.floor(z / U);
    if (col < 0 || col >= width || row < 0 || row >= height) return undefined;
    return tiles[row * width + col];
  };

  const land: { x: number; z: number; phase: number; model: ReturnType<typeof models.critter> }[] =
    [];
  const shoals: {
    x: number;
    z: number;
    phase: number;
    fish: ReturnType<typeof models.fish>[];
    wake: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  }[] = [];

  const ring = new THREE.RingGeometry(0.88, 1, 24);
  ring.rotateX(-Math.PI / 2);
  const density = tiles.length / 2200;

  for (const { tile, x, z } of habitat) {
    if (
      tile !== 'ground' ||
      land.length >= Math.min(34, Math.ceil(density * (region === 'lava' ? 8 : 21)))
    )
      continue;
    if (land.some((home) => Math.hypot(x - home.x, z - home.z) < 5.5)) continue;
    if (level.buildings.some((b) => Math.hypot((b.tileX + 1) * U - x, (b.tileY + 1) * U - z) < 5))
      continue;

    const rim = [at(x - 2, z), at(x + 2, z), at(x, z - 2), at(x, z + 2)];
    if (
      rim.includes('water') ||
      (region === 'forest' && !rim.includes('forest') && random() < 0.59)
    )
      continue;

    const model = models.critter();
    group.add(model.root);
    land.push({ x, z, phase: random() * 120, model });
  }

  if (region !== 'winter' && region !== 'lava') {
    const maxShoals = Math.min(18, Math.ceil(density * (region === 'desert' ? 6 : 12)));

    for (const { tile, x, z } of habitat) {
      if (tile !== 'water' || shoals.length >= maxShoals) continue;
      if (shoals.some((shoal) => Math.hypot(x - shoal.x, z - shoal.z) < 6)) continue;
      if (
        ![
          [-0.7, 0],
          [0.7, 0],
          [0, -0.7],
          [0, 0.7],
          [0, 0],
        ].every(([dx, dz]) => groundAt(x + dx, z + dz) < riverLevel - 0.22)
      )
        continue;

      const fish = Array.from({ length: 3 }, () => models.fish());
      const wake = new THREE.Mesh(
        ring,
        new THREE.MeshBasicMaterial({ color: 0xafd1cc, transparent: true, depthWrite: false }),
      );
      wake.renderOrder = 2;
      group.add(...fish.map((f) => f.root), wake);
      shoals.push({ x, z, phase: random() * 120, fish, wake });
    }
  }

  const flocks = Array.from(
    { length: Math.min(12, Math.max(2, Math.ceil(density * 7))) },
    (_, index) => {
      const x = width * U * (0.12 + 0.76 * random());
      const z = height * U * (0.12 + 0.76 * random());
      const birds = Array.from({ length: 2 + (index % 3) }, () => models.bird());
      group.add(...birds.map((b) => b.root));

      return {
        x,
        z,
        birds,
        phase: random() * turn,
        height: 3.2 + random() * 2.3,
        radius: 4 + random() * 6,
      };
    },
  );

  return {
    group,
    update(sim: GameSimulation, ground: Ground) {
      const time = sim.stats.elapsedTime;

      for (const { x, z, phase, model } of land) {
        const cycle = (time + phase) / 4.8;
        const step = Math.min(1, (cycle % 1) * 1.7);
        const loop = (Math.floor(cycle) + step * step * (3 - 2 * step)) * 1.14 + phase;
        const along = Math.cos(loop),
          across = Math.sin(loop);
        const px = x + along * 0.84,
          pz = z + across * 0.64;
        const tile = at(px, pz);
        model.root.visible = tile === 'ground' && sim.weather.localRain(px, pz) < 0.72;
        if (!model.root.visible) continue;

        const moving = step < 1;
        const hop =
          model.lizard || !moving
            ? 0
            : 0.073 * Math.abs(Math.sin(step * 3 * Math.PI)) * Math.sin(step * Math.PI);
        model.root.position.set(px, ground(px, pz) + hop, pz);
        model.root.rotation.y = Math.atan2(-across * 0.84, along * 0.64);
        model.root.rotation.x =
          (model.lizard ? 0.1 : 0.055) * Math.sin(time * (moving ? 8 : 2) + phase);
      }

      for (const { x, z, phase, fish, wake } of shoals) {
        const breach = ((time + phase) % 19) / 0.8;
        const loop = time * 0.92 + phase;
        fish.forEach(({ root, tail }, index) => {
          const angle = loop + index * 0.7,
            r = 0.49 + index * 0.1;
          const rise = index === 0 && breach < 1 ? 0.17 * Math.sin(breach * Math.PI) : 0;
          root.position.set(
            x + r * Math.cos(angle),
            riverLevel - 0.16 + rise,
            z + r * Math.sin(angle),
          );
          root.rotation.y = -angle;
          tail.rotation.y = Math.sin(time * 9 + index) * 0.49;
        });

        wake.visible = breach < 1;
        if (wake.visible) {
          wake.position.set(
            x + 0.49 * Math.cos(loop - 0.45),
            riverLevel + 0.013,
            z + 0.49 * Math.sin(loop - 0.45),
          );
          wake.scale.setScalar(0.14 + breach * 0.61);
          wake.material.opacity = 0.32 * Math.sin(Math.PI * breach);
        }
      }

      for (const flock of flocks) {
        const { x, z, birds, phase, height, radius } = flock;
        const angle = time * 0.23 + phase;
        const px = x + radius * Math.cos(angle);
        const pz = z + radius * Math.sin(angle);
        const y = height + Math.max(0, ground(px, pz)) + 0.65 * Math.sin(angle * 1.7);

        birds.forEach(({ root, wings }, index) => {
          root.position.set(
            px + index * 0.64 * Math.cos(angle + 0.6),
            y + index * 0.19,
            pz + index * 0.64 * Math.sin(angle + 0.6),
          );
          root.rotation.y = -angle;
          root.rotation.z = 0.18 + 0.16 * sim.weather.gust;

          const glide = Math.sin(time * 1.05 + phase) > 0.33;
          const flap = glide ? 0.12 : 0.2 + 0.67 * Math.sin(time * 11 + phase + index * 0.6);
          wings[0].rotation.z = -flap;
          wings[1].rotation.z = flap;
        });
      }
    },
    dispose() {
      models.dispose();
      ring.dispose();
      shoals.forEach(({ wake }) => wake.material.dispose());
    },
  };
}
