// Fit rock formations and smaller landmarks to the slope beneath them.

import * as THREE from 'three';
import type { LevelData } from '../types';
import { paintMaterial } from './paintedMaterial';
import { createLandform } from './landformMesh';
import { regionFor } from '../generateRealm';

export function landscapeDetails(level: LevelData, heightAt: (x: number, z: number) => number) {
  const group = new THREE.Group();
  const colors = ['#dbc79b', '#49434a', '#999b94', '#bef1fa'];
  const materials = colors.map((color) =>
    paintMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.86 }), 'plaster'),
  );
  const geometries = [
    new THREE.SphereGeometry(1, 12, 8),
    new THREE.ConeGeometry(1, 1, 7),
    new THREE.CylinderGeometry(0.82, 1, 1, 6),
  ];

  const shape = (
    root: THREE.Group,
    geo: number,
    mat: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
  ) => {
    const m = new THREE.Mesh(geometries[geo], materials[mat]);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = m.receiveShadow = true;
    root.add(m);

    return m;
  };

  const occupied: { x: number; z: number }[] = [];
  const landforms = (level.landmarks ?? []).map((site) => {
    const mesh = createLandform(site.kind, regionFor(level), site.seed);
    const x = ((site.cell % level.width) + 1) * 2;
    const z = (Math.floor(site.cell / level.width) + 1) * 2;
    const y = heightAt(x, z);
    const cos = Math.cos(site.facing);
    const sin = Math.sin(site.facing);
    const vertices = mesh.geometry.getAttribute('position');

    for (let i = 0; i < vertices.count; i++) {
      const dx = vertices.getX(i),
        dz = vertices.getZ(i);
      const foot = heightAt(x + dx * cos + dz * sin, z - dx * sin + dz * cos);
      vertices.setY(i, vertices.getY(i) + foot - y);
    }

    mesh.geometry.computeVertexNormals();
    mesh.position.set(x, y, z);
    mesh.rotation.y = site.facing;
    group.add(mesh);
    occupied.push({ x, z });

    return mesh;
  });

  const seed = level.landscapeSeed ?? 17;

  for (let i = 0; i < level.tiles.length; i++) {
    if (level.tiles[i] !== 'ground') continue;
    const rand = Math.sin((i + (seed % 1399)) * 12.9898) * 43758.5453;
    if (rand - Math.floor(rand) > 0.065) continue;
    const col = i % level.width;
    const row = Math.floor(i / level.width);
    const x = col * 2 + 1;
    const z = row * 2 + 1;
    if (col < 2 || row < 2 || col >= level.width - 2 || row >= level.height - 2) continue;
    if (occupied.some((p) => Math.hypot(p.x - x, p.z - z) < 15)) continue;

    if (
      level.buildings.some(
        (b) => Math.abs(b.tileX + 1 - col) < 4 && Math.abs(b.tileY + 1 - row) < 4,
      )
    )
      continue;

    const near = (dx: number, dy: number) => level.tiles[i + dx + dy * level.width];
    const root = new THREE.Group();
    if (
      (level.region === 'desert' || level.biome === 'volcanic') &&
      (near(1, 0) === 'rock' || i % 6 === 0)
    ) {
      root.position.set(x, heightAt(x, z), z);
      root.rotation.y = i;
      shape(root, 0, 0, 0, 0.17, 0, 0.31, 0.22, 0.4);
      shape(root, 0, 0, 0, 0.1, 0.36, 0.16, 0.11, 0.31);
      for (const side of [-1, 1]) {
        shape(root, 0, 1, side * 0.22, 0.23, 0.14, 0.085, 0.11, 0.1);
        shape(root, 1, 0, side * 0.41, 0.31, -0.09, 0.095, 0.54, 0.11).rotation.z = -side * 0.94;
      }
    } else if (
      (level.region === 'mountains' || level.biome === 'arctic') &&
      near(1, 0) === 'rock'
    ) {
      root.position.set(x, heightAt(x, z), z);

      for (let j = 0; j < 4; j++) {
        const radius = 0.34 - j * 0.061;
        shape(
          root,
          2,
          level.biome === 'arctic' && j === 3 ? 3 : 2,
          0.04 * Math.sin(i + j),
          0.11 + j * 0.19,
          0,
          radius,
          0.22,
          radius * 0.86,
        ).rotation.y = i + j;
      }
    } else continue;

    occupied.push({ x, z });
    group.add(root);
  }

  return {
    group,
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      landforms.forEach((mesh) => {
        mesh.geometry.dispose();
        mesh.material.dispose();
      });
    },
  };
}
