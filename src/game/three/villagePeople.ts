// Pose the villagers and their tools as they walk, work and fight fires.

import * as T from 'three';
import { villageBuildTime } from '../villageLife';
import type { GameSimulation } from '../types';
import type { MaterialBank } from './materials';
import { makeWorksite } from './construction';
import { makeFigure, trades } from './figures';
import { box, mesh, batchStaticParts, enableShadows } from './modelGeometry';

export class VillagePeople {
  readonly group = new T.Group();
  private residents = new Map<number, ReturnType<typeof makeFigure>>();
  private sites = new Map<number, ReturnType<typeof makeWorksite>>();
  private rubble = new Map<number, T.Group>();
  private benches = new Map<number, T.Group>();
  private buckets = new Map<number, T.Group>();
  private readonly bucketBody = new T.CylinderGeometry(0.106, 0.078, 0.16, 8, 1, true);
  private readonly bucketWater = new T.CircleGeometry(0.087, 8).rotateX(-Math.PI / 2);
  private readonly bucketHandle = new T.TorusGeometry(0.093, 0.012, 5, 10, Math.PI);
  private readonly water = new T.MeshStandardMaterial({ color: '#91bac1', roughness: 0.38 });
  private readonly charredWood = new T.MeshStandardMaterial({ color: '#37261e', roughness: 0.98 });

  constructor(private mats: MaterialBank) {}

  figureAt(home: number) {
    return this.residents.get(home)?.root;
  }

  update(sim: GameSimulation, scale: number, ground: (x: number, z: number) => number) {
    const t = sim.stats.elapsedTime;

    for (const r of sim.residents) {
      let figure = this.residents.get(r.home);
      const trade = trades[r.variant % trades.length];
      if (!figure) {
        figure = makeFigure(trade, 'neutral', this.mats, r.variant % 20);
        this.residents.set(r.home, figure);
        this.group.add(figure.root);
        const bucket = new T.Group();
        const grip = figure.root.getObjectByName('grip')!;
        bucket.userData.tool = [...grip.children];
        mesh(bucket, this.bucketBody, this.mats.oak, 0, -0.11, 0.12);
        mesh(bucket, this.bucketWater, this.water, 0, -0.055, 0.12);
        mesh(bucket, this.bucketHandle, this.mats.timber, 0, -0.048, 0.12);
        grip.add(bucket);
        this.buckets.set(r.home, bucket);

        if (trade === 'carpenter' || trade === 'porter') {
          const bench = new T.Group();
          const sin = Math.sin(r.facing);
          const cos = Math.cos(r.facing);
          const cx = ((r.home % sim.level.width) + 0.5) * 2;
          const cz = (Math.floor(r.home / sim.level.width) + 0.5) * 2;
          const x = cx + 1.4 * sin + 0.6 * cos;
          const z = cz + 1.4 * cos - 0.6 * sin;
          bench.position.set(x, ground(x, z), z);
          bench.scale.setScalar(0.35 / 0.252);
          bench.rotation.y = r.facing;

          if (trade === 'carpenter') {
            box(bench, this.mats.oak, 0, 0.19, 0, 0.36, 0.033, 0.15);
            for (const side of [-1, 1])
              box(bench, this.mats.timber, side * 0.13, 0.09, 0, 0.035, 0.18, 0.12);
            box(bench, this.mats.linen, 0.03, 0.22, 0, 0.19, 0.028, 0.083);
          } else
            mesh(bench, new T.CylinderGeometry(0.091, 0.079, 0.17, 10), this.mats.oak, 0, 0.085, 0);

          batchStaticParts(bench, new Set());
          enableShadows(bench);
          this.benches.set(r.home, bench);
          this.group.add(bench);
        }
      }

      const bench = this.benches.get(r.home);
      if (bench) bench.visible = sim.villageSites.get(r.home)?.phase === 'standing';
      const dead = r.hp <= 0;
      const fall = Math.min(1, Math.max(0, (t - r.diedAt) * 2.4));
      figure.root.visible = !dead || t - r.diedAt < 4;
      if (!figure.root.visible) continue;

      const x = r.x * scale,
        z = r.y * scale;
      const bucket = this.buckets.get(r.home)!;
      bucket.visible = !dead && r.firefighting?.target !== undefined;
      for (const tool of bucket.userData.tool as T.Object3D[]) tool.visible = !bucket.visible;
      const throwAge = t - (r.firefighting?.lastThrow ?? -10);
      const douse = r.activity === 'douse' ? 0.16 + 0.84 * Math.max(0, 1 - throwAge * 2.5) : 0;
      figure.root.position.set(x, ground(x, z) + 0.01, z);
      figure.root.rotation.set(0, r.angle, dead ? fall * 1.48 : 0, 'YXZ');

      figure.pose(
        dead ? r.diedAt : t + r.variant,
        !dead && r.activity === 'walk',
        0,
        !dead && r.activity === 'work',
        dead ? 0 : douse,
      );
    }

    for (const [id, s] of sim.villageSites) {
      if (id !== s.home) continue;
      const x = ((id % sim.level.width) + 0.5) * 2;
      const z = (Math.floor(id / sim.level.width) + 0.5) * 2;
      let rubble = this.rubble.get(id);

      if (s.phase === 'ruin' && !rubble) {
        rubble = new T.Group();

        for (let i = 0; i < 8; i++) {
          const a = i * 2.39;
          mesh(
            rubble,
            new T.DodecahedronGeometry(0.1 + (i % 3) * 0.03),
            this.mats.stone,
            Math.sin(a) * 0.42,
            0.06,
            Math.cos(a) * 0.4,
          ).scale.y = 0.67;
        }

        box(rubble, this.mats.oak, 0.12, 0.105, -0.11, 0.69, 0.062, 0.071).rotation.y = 0.58;
        batchStaticParts(rubble, new Set());
        enableShadows(rubble);
        rubble.position.set(x, ground(x, z), z);
        this.rubble.set(id, rubble);
        this.group.add(rubble);
      }

      if (rubble) {
        rubble.visible = s.phase === 'ruin';
        if (rubble.userData.burned !== s.burned) {
          rubble.userData.burned = s.burned;
          for (const part of rubble.children) {
            if (part instanceof T.Mesh && [this.mats.oak, this.charredWood].includes(part.material))
              part.material = s.burned ? this.charredWood : this.mats.oak;
          }
        }
      }

      let site = this.sites.get(id);
      if (s.phase === 'building') {
        if (!site) {
          site = makeWorksite(this.mats, 1.18, 1.1, 1.1, true);
          this.sites.set(id, site);
          this.group.add(site.root);
        }
        site.root.position.set(x, ground(x, z), z);
        site.root.rotation.y = sim.level.villagePlots?.[id]?.facing ?? 0;
        site.update(1 - (s.due - t) / villageBuildTime, t);
      } else if (site) {
        site.dispose();
        this.sites.delete(id);
      }
    }
  }

  dispose() {
    for (const site of this.sites.values()) site.dispose();
    this.group.traverse((o) => {
      if (
        o instanceof T.Mesh &&
        !o.userData.sharedFigure &&
        ![this.bucketBody, this.bucketWater, this.bucketHandle].includes(o.geometry)
      )
        o.geometry.dispose();
    });

    this.group.removeFromParent();
    this.bucketBody.dispose();
    this.bucketWater.dispose();
    this.bucketHandle.dispose();
    this.water.dispose();
    this.charredWood.dispose();
  }
}
