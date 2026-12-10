// Reveal sections of a building as work on the site progresses.

import * as T from 'three';
import type { MaterialBank } from './materials';
import { batchStaticParts, box, enableShadows, mesh, timber } from './modelGeometry';
import { makeFigure } from './figures';

export function assembleModel(root: T.Group, axis: 'x' | 'y' | 'z', skip: T.Object3D[] = []) {
  root.updateWorldMatrix(true, true);
  const normal = new T.Vector3();
  normal[axis] = -1;
  const plane = new T.Plane(normal);
  const bounds = new T.Box3(),
    localBounds = new T.Box3();
  const originals = new Map<T.Mesh, T.Material | T.Material[]>();
  const cutMaterials = new Map<T.Material, T.Material>();

  function cut(source: T.Material) {
    let material = cutMaterials.get(source);
    if (!material) {
      material = source.clone();
      material.onBeforeCompile = source.onBeforeCompile;
      material.customProgramCacheKey = () => source.customProgramCacheKey();
      material.clippingPlanes = [plane];
      material.clipShadows = true;
      cutMaterials.set(source, material);
    }

    return material;
  }

  root.traverse((part) => {
    if (!(part instanceof T.Mesh) || skip.includes(part)) return;
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
    bounds.union(localBounds.copy(part.geometry.boundingBox!).applyMatrix4(part.matrixWorld));
    originals.set(part, part.material);
    part.material = Array.isArray(part.material) ? part.material.map(cut) : cut(part.material);
  });

  const courses = Math.max(
    1,
    Math.ceil((bounds.max[axis] - bounds.min[axis]) / (axis === 'y' ? 0.095 : 0.19)),
  );

  return {
    bounds,
    show(progress: number) {
      const course = Math.floor(Math.max(0, Math.min(1, progress)) * courses);
      plane.constant = T.MathUtils.lerp(
        bounds.min[axis] - 0.01,
        bounds.max[axis] + 0.01,
        course / courses,
      );
    },
    finish() {
      originals.forEach((material, part) => {
        part.material = material;
      });
      cutMaterials.forEach((material) => material.dispose());
    },
  };
}

export function makeWorksite(
  m: MaterialBank,
  w: number,
  d: number,
  height: number,
  frameOnly = false,
) {
  const root = new T.Group(),
    stages: T.Group[] = [];
  const half = w * 0.5,
    edge = d * 0.5;

  function stage() {
    const g = new T.Group();
    stages.push(g);
    root.add(g);
    return g;
  }

  const footing = stage();
  const posts = stage();
  const braces = stage();
  const platform = stage();
  const roof = stage();

  for (const x of [-half, half])
    for (const z of [-edge, edge]) {
      box(footing, m.stone, x, 0.055, z, 0.2, 0.11, 0.19);
      timber(posts, m.oak, [x, 0, z], [x, height, z], 0.05);
      for (const y of [0.34, 0.69]) box(braces, m.linen, x, height * y, z, 0.062, 0.052, 0.065);
    }

  for (const z of [-edge, edge]) {
    timber(braces, m.oak, [-half, 0.07, z], [half, height * 0.67, z], 0.038);
    timber(braces, m.timber, [half, 0.07, z], [-half, height * 0.67, z], 0.038);
    box(platform, m.oak, 0, height * 0.58, z, w + 0.17, 0.055, 0.17);
    box(platform, m.oak, 0, height * 0.58, z + 0.14, w + 0.14, 0.048, 0.098);
  }

  const lx = -half + 0.23;

  for (const side of [-0.075, 0.075])
    timber(
      braces,
      m.oak,
      [lx + side, 0.02, edge + 0.31],
      [lx + side, height * 0.61, edge + 0.05],
      0.026,
    );

  for (let n = 1; n < 7; n++) {
    const t = n / 7;
    box(braces, m.timber, lx, height * 0.61 * t, edge + 0.31 - 0.26 * t, 0.18, 0.026, 0.032);
  }

  if (frameOnly) {
    for (const z of [-edge, 0, edge]) {
      timber(roof, m.timber, [-half, height * 0.77, z], [0, height * 1.09, z], 0.055);
      timber(roof, m.timber, [0, height * 1.09, z], [half, height * 0.77, z], 0.055);
      box(roof, m.oak, 0, height * 0.77, z, w, 0.049, 0.052);
    }
    box(roof, m.oak, 0, height * 1.09, 0, 0.06, 0.06, d + 0.11);
    for (let i = 0; i < 6; i++)
      box(footing, m.stone, ((i - 2.5) * w) / 6, 0.07, edge, w / 6 - 0.017, 0.14, 0.16);
  }

  for (const g of stages) batchStaticParts(g, new Set());
  const hoist = new T.Group();
  root.add(hoist);
  const mast = height + 0.34;
  box(hoist, m.timber, half, 0.5 * mast, edge, 0.07, mast, 0.07);
  box(hoist, m.oak, half - 0.22, mast, edge, 0.56, 0.059, 0.07);
  timber(hoist, m.oak, [half, mast - 0.36, edge], [half - 0.34, mast, edge], 0.047);

  mesh(
    hoist,
    new T.CylinderGeometry(0.065, 0.065, 0.075, 10).rotateX(Math.PI / 2),
    m.copper,
    half - 0.42,
    mast,
    edge,
  );

  const rope = box(hoist, m.linen, half - 0.42, 0, edge, 0.014, 1, 0.014);
  const pallet = new T.Group();
  hoist.add(pallet);
  box(pallet, m.oak, 0, 0, 0, 0.36, 0.047, 0.22);

  for (const x of [-0.1, 0.1]) {
    box(pallet, m.stone, x, 0.068, 0, 0.15, 0.085, 0.15);
    timber(pallet, m.linen, [x, 0, 0], [0, 0.2, 0], 0.012);
  }

  const worker = makeFigure('carpenter', 'neutral', m, 3);
  root.add(worker.root);
  enableShadows(root);
  return {
    root,
    update(p: number, t: number) {
      stages.forEach((s, i) => {
        s.visible = p >= [0, 0.07, 0.17, 0.3, 0.64][i];
      });
      hoist.visible = p > 0.13 && p < 0.97;
      const lift = (0.5 - 0.5 * Math.cos(t * 2.2)) * (mast - 0.38);
      pallet.position.set(half - 0.42, 0.09 + lift, edge);

      const length = mast - pallet.position.y - 0.2;
      rope.position.y = mast - length / 2;
      rope.scale.y = length;
      worker.root.position.set(-half + 0.34, p > 0.44 ? height * 0.58 + 0.035 : 0, edge + 0.1);
      worker.root.rotation.y = p > 0.44 ? Math.PI * 0.68 : -0.35;
      worker.pose(t, false, 0, true);
    },
    dispose() {
      root.traverse((o) => {
        if (o instanceof T.Mesh && !o.userData.sharedFigure) o.geometry.dispose();
      });
      root.removeFromParent();
    },
  };
}
