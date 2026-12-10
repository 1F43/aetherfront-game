// Lay out planted beds, crops and flowers around village houses.

import * as THREE from 'three';
import type { LevelData, VillageBed } from '../types';
import type { GroundConditions } from './groundConditions';
import { regionFor } from '../generateRealm';
import { soilNoise } from './roadSurface';

const crops = { flowers: 1, greens: 2, grain: 3, fallow: 4 };

function flowerClump(petal: THREE.Color) {
  const points: number[] = [],
    colors: number[] = [];
  const leaf = new THREE.Color('#537443');
  const pollen = new THREE.Color('#e0a744');

  function triangle(color: THREE.Color, a: number[], b: number[], c: number[]) {
    points.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  }

  for (let i = 0; i < 4; i++) {
    const angle = i * 2.4;
    const x = 0.13 * Math.cos(angle);
    const z = 0.13 * Math.sin(angle);
    const h = 0.2 + 0.045 * (i % 3);
    triangle(leaf, [x - 0.014, 0, z], [x + 0.014, 0, z], [x, h, z + 0.014]);

    triangle(
      leaf,
      [x, h * 0.3, z],
      [x + 0.04, h * 0.42, z - 0.02],
      [x + 0.096, h * 0.68, z - 0.03],
    );

    triangle(
      leaf,
      [x, h * 0.22, z],
      [x - 0.08, h * 0.55, z + 0.035],
      [x - 0.032, h * 0.46, z + 0.045],
    );

    for (let j = 0; j < 5; j++) {
      const a = angle + j * Math.PI * 0.4,
        dx = Math.cos(a),
        dz = Math.sin(a);
      const left = [x + 0.05 * dx - 0.028 * dz, h + 0.016, z + 0.05 * dz + 0.028 * dx];
      const right = [x + 0.05 * dx + 0.028 * dz, h + 0.016, z + 0.05 * dz - 0.028 * dx];
      triangle(petal, [x, h, z], left, right);
      triangle(petal, left, [x + 0.074 * dx, h + 0.029, z + 0.074 * dz], right);

      triangle(
        pollen,
        [x, h + 0.008, z],
        [x + 0.02 * dx, h + 0.013, z + 0.02 * dz],
        [x + 0.02 * Math.cos(a + 1.257), h + 0.013, z + 0.02 * Math.sin(a + 1.257)],
      );
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  return geo;
}

function cropGeometry(grain: boolean) {
  const points: number[] = [],
    colors: number[] = [];
  const base = new THREE.Color(grain ? '#778149' : '#48704a');
  const tip = new THREE.Color(grain ? '#d0b26a' : '#a1b477');

  function strip(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
    for (const [point, tint] of [
      [a, base],
      [b, tip],
      [c, tip],
      [a, base],
      [c, tip],
      [d, tip],
    ] as const) {
      points.push(point.x, point.y, point.z);
      colors.push(tint.r, tint.g, tint.b);
    }
  }

  for (let i = 0; i < (grain ? 7 : 10); i++) {
    const a = i * 2.4,
      dx = Math.cos(a),
      dz = Math.sin(a);
    const pt = (r: number, y: number, w = 0) =>
      new THREE.Vector3(dx * r - dz * w, y, dz * r + dx * w);

    if (grain) {
      const r = 0.045 + 0.06 * (i % 3),
        h = 0.32 + 0.06 * (i % 4);
      strip(pt(r * 0.3, 0), pt(r, h, -0.012), pt(r + 0.018, h + 0.045), pt(r, h, 0.012));

      for (let j = 0; j < 4; j++)
        strip(
          pt(r + j * 0.008, h + j * 0.033 - 0.06),
          pt(r + 0.012, h + j * 0.033, -0.03 + j * 0.003),
          pt(r + 0.03, h + j * 0.033 + 0.032),
          pt(r + 0.012, h + j * 0.033, 0.025 - j * 0.003),
        );
    } else {
      const r = 0.21 - 0.011 * i,
        h = 0.1 + 0.012 * i;
      strip(pt(0, 0.018), pt(r * 0.61, h, -0.054), pt(r, h * 0.79), pt(r * 0.61, h, 0.054));
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.name = grain ? 'Grain rows' : 'Kitchen greens';

  return geometry;
}

export function villageGardens(level: LevelData, conditions: GroundConditions) {
  const region = regionFor(level);
  const beds = new Map<number, VillageBed>();
  const standards = new Set(level.sectors.map((s) => s.flagTileY * level.width + s.flagTileX));
  const pixels = new Uint8Array(level.width * level.height * 4);

  for (const [key, bed] of Object.entries(level.villageBeds ?? {})) {
    const id = Number(key);
    if (
      level.tiles[id] !== 'ground' ||
      standards.has(id) ||
      (region === 'lava' && bed.crop !== 'flowers')
    )
      continue;

    const crop = region === 'winter' && bed.crop !== 'flowers' ? 'fallow' : bed.crop;
    beds.set(id, { ...bed, crop });
    pixels[id * 4] = crops[crop];
    pixels[id * 4 + 1] = bed.across ? 255 : 0;
  }

  const texture = new THREE.DataTexture(pixels, level.width, level.height);
  texture.needsUpdate = true;

  function tilledAt(x: number, z: number) {
    const bed = beds.get(Math.floor(z / 2) * level.width + Math.floor(x / 2));
    return bed && Math.abs((x % 2) - 1) < 0.85 && Math.abs((z % 2) - 1) < 0.85;
  }

  function plant(
    group: THREE.Group,
    ground: (x: number, z: number) => number,
    clear: (x: number, z: number) => boolean,
  ) {
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 1,
    });
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    conditions.vegetation(material);
    conditions.vegetation(depth);

    const batches: THREE.InstancedMesh[] = [];
    const dummy = new THREE.Object3D();
    const pigments =
      region === 'winter'
        ? ['#e1dfed', '#ad9ddb', '#e8bf75']
        : region === 'lava' || region === 'desert'
          ? ['#e18060', '#edbc60', '#c08bb5']
          : ['#d591ba', '#b3a0df', '#f6d789'];

    for (const crop of ['grain', 'greens', ...pigments] as const) {
      const flower = crop.startsWith('#');
      const poses: THREE.Matrix4[] = [];

      for (const [id, bed] of beds) {
        const pigmentIndex =
          ((Math.imul(id, 2654435761) ^ (level.landscapeSeed ?? 59)) >>> 0) % pigments.length;
        if (bed.crop !== (flower ? 'flowers' : crop) || (flower && crop !== pigments[pigmentIndex]))
          continue;
        const cx = (id % level.width) * 2 + 1,
          cz = Math.floor(id / level.width) * 2 + 1;
        const columns = crop === 'grain' ? 8 : flower ? 4 : 5;

        for (let row = -1; row <= 1; row++)
          for (let col = 0; col < columns; col++) {
            const jitter = soilNoise(id + col, row + 7, level.landscapeSeed ?? 59);
            const along = ((col + 0.5) * 1.6) / columns - 0.8 + (jitter - 0.5) * 0.09;
            const cross =
              row * (flower ? 0.36 : 0.5) + (flower ? 0.1 : 0.045) * Math.sin(along * 3 + id);
            const x = cx + (bed.across ? along : cross);
            const z = cz + (bed.across ? cross : along);
            if (!clear(x, z)) continue;
            dummy.position.set(x, ground(x, z) - 0.012, z);
            dummy.rotation.y = jitter * 6.28;
            dummy.scale.setScalar(
              (0.72 + 0.46 * jitter) * (flower && region === 'winter' ? 0.82 : 1),
            );
            dummy.updateMatrix();
            poses.push(dummy.matrix.clone());
          }
      }

      if (!poses.length) continue;
      const geometry = flower ? flowerClump(new THREE.Color(crop)) : cropGeometry(crop === 'grain');
      const mesh = new THREE.InstancedMesh(geometry, material, poses.length);
      poses.forEach((pose, i) => mesh.setMatrixAt(i, pose));
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      mesh.customDepthMaterial = depth;
      group.add(mesh);
      batches.push(mesh);
    }

    return () => {
      for (const mesh of batches) {
        mesh.dispose();
        mesh.geometry.dispose();
      }
      material.dispose();
      depth.dispose();
    };
  }

  return { texture, tilledAt, plant };
}
