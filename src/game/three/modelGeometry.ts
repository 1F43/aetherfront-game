// Build common model parts and batch the pieces that move together.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
) {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(x, y, z);
  parent.add(part);
  return part;
}

export function box(
  parent: THREE.Object3D,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
) {
  return mesh(parent, new THREE.BoxGeometry(width, height, depth), material, x, y, z);
}

export function timber(
  parent: THREE.Object3D,
  material: THREE.Material,
  start: [number, number, number],
  end: [number, number, number],
  width: number,
  depth = width,
) {
  const from = new THREE.Vector3(...start);
  const to = new THREE.Vector3(...end);
  const center = from.clone().lerp(to, 0.5);
  const direction = to.sub(from);

  const part = box(
    parent,
    material,
    center.x,
    center.y,
    center.z,
    width,
    direction.length(),
    depth,
  );

  part.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, direction.normalize());
  return part;
}

export function profile(
  parent: THREE.Object3D,
  material: THREE.Material,
  points: [number, number][],
  depth: number,
  x: number,
  y: number,
  z: number,
) {
  const outline = new THREE.Shape(points.map(([px, py]) => new THREE.Vector2(px, py)));
  const geometry = new THREE.ExtrudeGeometry(outline, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);
  return mesh(parent, geometry, material, x, y, z);
}

export function enableShadows(root: THREE.Object3D) {
  root.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });
}

export function batchStaticParts(root: THREE.Group, animated: Set<THREE.Object3D>) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const bins = new Map<THREE.Material, THREE.Mesh[]>();

  const visit = (object: THREE.Object3D) => {
    if (animated.has(object)) return;
    if (
      object instanceof THREE.Mesh &&
      !object.userData.sharedFigure &&
      !Array.isArray(object.material)
    ) {
      const pieces = bins.get(object.material) ?? [];
      pieces.push(object);
      bins.set(object.material, pieces);
    }

    object.children.forEach(visit);
  };

  visit(root);
  const removed = new Set<THREE.BufferGeometry>();

  for (const [material, meshes] of bins) {
    if (meshes.length < 2) continue;
    const pieces = meshes.map((mesh) => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      return geometry.applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));
    });
    const combined = mergeGeometries(pieces);
    pieces.forEach((piece) => piece.dispose());
    if (!combined) continue;
    meshes.forEach((mesh) => {
      removed.add(mesh.geometry);
      mesh.removeFromParent();
    });
    root.add(new THREE.Mesh(combined, material));
  }

  root.traverse((object) => {
    if (object instanceof THREE.Mesh) removed.delete(object.geometry);
  });
  removed.forEach((geometry) => geometry.dispose());
}
