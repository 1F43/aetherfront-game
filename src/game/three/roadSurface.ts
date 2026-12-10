// Trace lanes, cart tracks and footpaths into the terrain textures.

import * as THREE from 'three';
import type { LevelData } from '../types';
import { streetFacing, villageDoorOffset } from '../villageFrontage';
import { villageStreetWidth } from '../villages';
import { BUILDING_STATS, WORLD_UNITS_PER_TILE } from '../constants';

type Point = { x: number; y: number };
export type PavingRun = { points: Point[]; radius: number; doorstep: boolean };
export type RoadApproach = (
  bank: number,
  horizontal: boolean,
  along: number,
  cross: number,
) => { side: number; slope: number } | undefined;

export function soilNoise(x: number, z: number, seed: number) {
  const col = Math.floor(x),
    row = Math.floor(z);

  const hash = (i: number, j: number) => {
    const n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ seed;
    return (Math.imul(n ^ (n >>> 13), 1274126177) >>> 0) / 4294967296;
  };

  const dx = x - col,
    dz = z - row;
  const u = dx * dx * (3 - 2 * dx),
    v = dz * dz * (3 - 2 * dz);

  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(col, row), hash(col + 1, row), u),
    THREE.MathUtils.lerp(hash(col, row + 1), hash(col + 1, row + 1), u),
    v,
  );
}

export function roadRadiusAt(level: LevelData, id: number) {
  const tile = level.tiles[id];
  const laneWidth = level.villageLanes?.[id];
  if (tile !== 'road' && tile !== 'bridge' && (tile === 'lane' || laneWidth !== undefined)) {
    const width = laneWidth ?? villageStreetWidth;
    return width * (width < villageStreetWidth ? 0.89 : 1.12);
  }

  const seed = (level.landscapeSeed ?? 59) >>> 0;
  return (
    0.4 +
    0.085 *
      (soilNoise((id % level.width) * 0.42, Math.floor(id / level.width) * 0.42, seed + 13) - 0.5)
  );
}

export function roadSurface(level: LevelData) {
  const { width, height, tiles } = level;
  const seed = (level.landscapeSeed ?? 59) >>> 0;
  const pavingRuns = new Map<number, PavingRun[]>();
  const bankRoads = new Map<number, Point[][]>();
  const entrances: { id: number; road: number; dx: number; dy: number }[] = [];
  const resolution = Math.max(width, height) <= 72 ? 18 : 12;
  const stride = width * resolution,
    rows = height * resolution;
  const data = new Uint8Array(stride * rows * 4);
  const main = (id: number) => tiles[id] === 'road' || tiles[id] === 'bridge';
  const lane = (id: number) => tiles[id] === 'lane' || level.villageLanes?.[id] !== undefined;
  const laneWidth = (id: number) => level.villageLanes?.[id] ?? villageStreetWidth;
  const sidePath = (id: number) => lane(id) && !main(id) && laneWidth(id) < villageStreetWidth;

  const directions = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  const bridgeAxes = new Map(level.bridgeDirections);
  const at = (x: number, y: number) =>
    x < 0 || x >= width || y < 0 || y >= height ? -1 : y * width + x;
  const wings = new Set(Object.values(level.villagePlots ?? {}).map((p) => p.wingTile));

  for (let id = 0; id < tiles.length; id++) {
    if (tiles[id] !== 'village' || wings.has(id)) continue;
    const facing = level.villagePlots?.[id]?.facing ?? streetFacing(level, id);
    const dx = Math.round(Math.sin(facing));
    const dy = Math.round(Math.cos(facing));
    const road = at((id % width) + dx, Math.floor(id / width) + dy);
    if (main(road) || lane(road)) entrances.push({ id, road, dx, dy });
  }

  const fronts = new Set(entrances.map((entry) => entry.road));
  const halfway = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  const toward = (a: Point, b: Point, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });

  const buildings = new Set<number>();

  for (const building of level.buildings) {
    const { wTiles, hTiles } = BUILDING_STATS[building.kind];
    for (let y = 0; y < hTiles; y++)
      for (let x = 0; x < wTiles; x++) buildings.add(at(building.tileX + x, building.tileY + y));
  }

  let centers: Point[] = tiles.map((_, id) => ({
    x: (id % width) + 0.5,
    y: Math.floor(id / width) + 0.5,
  }));

  const survey = tiles.map((_, id) => {
    if (tiles[id] !== 'road' || buildings.has(id)) return [];
    const x = id % width,
      y = Math.floor(id / width);
    const adjacent = directions.map(([dx, dy]) => at(x + dx, y + dy));
    if (adjacent.some((n) => tiles[n] === 'water' || tiles[n] === 'bridge')) return [];

    return adjacent.filter(main);
  });

  const gridCenters = centers;

  for (let pass = 0; pass < 4; pass++) {
    centers = centers.map((p, id) => {
      if (survey[id].length !== 2) return p;
      const [a, b] = survey[id];
      const mid = halfway(centers[a], centers[b]);
      const anchor = gridCenters[id];

      return {
        x: THREE.MathUtils.clamp((mid.x + p.x) * 0.5, anchor.x - 0.36, anchor.x + 0.36),
        y: THREE.MathUtils.clamp((mid.y + p.y) * 0.5, anchor.y - 0.36, anchor.y + 0.36),
      };
    });
  }

  centers = centers.map((p, id) => {
    if (lane(id) && !main(id)) {
      const phase = seed % 293;
      const x = id % width,
        y = Math.floor(id / width);

      const open = (dx: number, dy: number) => {
        const tile = tiles[at(x + dx, y + dy)];
        return tile === 'ground' || tile === 'lane' || tile === 'road' ? 0.59 : 0.33;
      };

      const exits = directions.filter(([dx, dy]) => {
        const next = at(x + dx, y + dy);
        return lane(next) || main(next);
      });
      const turnX = exits.length === 2 ? 0.27 * (exits[0][0] + exits[1][0]) : 0;
      const turnY = exits.length === 2 ? 0.27 * (exits[0][1] + exits[1][1]) : 0;
      const bend = fronts.has(id) ? 0.19 : 0.39;
      const bowX = turnX + bend * Math.sin(p.y * 1.05 + phase + 0.46 * p.x);
      const bowY = turnY + bend * Math.sin(p.x * 1.13 - phase - 0.37 * p.y);

      return {
        x: p.x + THREE.MathUtils.clamp(bowX, -open(-1, 0), open(1, 0)),
        y: p.y + THREE.MathUtils.clamp(bowY, -open(0, -1), open(0, 1)),
      };
    }

    if (!survey[id].length) return p;
    const x = id % width;
    const y = Math.floor(id / width);
    const anchor = gridCenters[id];

    const clearance = (dx: number, dy: number) => {
      const n = at(x + dx, y + dy);
      return !buildings.has(n) && ['ground', 'road', 'lane'].includes(tiles[n]) ? 0.68 : 0.14;
    };

    const phase = seed % 127;
    const swayX = 0.56 * Math.sin(anchor.y * 0.79 + 0.21 * anchor.x + phase);
    const swayY = 0.58 * Math.sin(anchor.x * 0.74 - 0.23 * anchor.y - phase);
    const dx = THREE.MathUtils.clamp(p.x - anchor.x + swayX, -clearance(-1, 0), clearance(1, 0));
    const dy = THREE.MathUtils.clamp(p.y - anchor.y + swayY, -clearance(0, -1), clearance(0, 1));
    const diagonal = clearance(Math.sign(dx), Math.sign(dy));

    return {
      x: anchor.x + THREE.MathUtils.clamp(dx, -diagonal, diagonal),
      y: anchor.y + THREE.MathUtils.clamp(dy, -diagonal, diagonal),
    };
  });

  function stroke(a: Point, b: Point, radius: number, channel: number) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const reach = radius * 1.55 + 0.09;
    const left = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach) * resolution));
    const right = Math.min(stride - 1, Math.ceil((Math.max(a.x, b.x) + reach) * resolution));
    const top = Math.max(0, Math.floor((Math.min(a.y, b.y) - reach) * resolution));
    const bottom = Math.min(rows - 1, Math.ceil((Math.max(a.y, b.y) + reach) * resolution));

    for (let y = top; y <= bottom; y++)
      for (let x = left; x <= right; x++) {
        const px = (x + 0.5) / resolution - a.x;
        const py = (y + 0.5) / resolution - a.y;
        const t = length ? THREE.MathUtils.clamp((px * dx + py * dy) / length, 0, 1) : 0;
        const distance = Math.hypot(px - t * dx, py - t * dy);
        const i = (y * stride + x) * 4 + channel;
        data[i] = Math.max(data[i], Math.round(255 * (1 - distance / reach)));
      }
  }

  function trace(id: number, points: Point[], radius: number, channel: number, doorstep = false) {
    for (let i = 1; i < points.length; i++) stroke(points[i - 1], points[i], radius, channel);
    if (!doorstep && tiles[id] !== 'bridge') {
      const runs = bankRoads.get(id) ?? [];
      runs.push(points);
      bankRoads.set(id, runs);
    }
    if (channel === 0) return;
    const runs = pavingRuns.get(id) ?? [];
    runs.push({ points, radius, doorstep });
    pavingRuns.set(id, runs);
  }

  function bend(start: Point, control: Point, end: Point) {
    return Array.from({ length: 7 }, (_, i) => {
      const t = i / 6,
        u = 1 - t;
      return {
        x: u * u * start.x + 2 * u * t * control.x + t * t * end.x,
        y: u * u * start.y + 2 * u * t * control.y + t * t * end.y,
      };
    });
  }

  function cartFork(id: number, arms: Point[], radius: number) {
    const center = centers[id];

    const villageDistance = (p: Point) =>
      entrances.reduce((nearest, entry) => {
        const door = gridCenters[entry.id];
        return Math.min(nearest, (door.x - p.x) ** 2 + (door.y - p.y) ** 2);
      }, 36);

    const distances = arms.map(villageDistance);
    const stem = distances.indexOf(Math.max(...distances));
    // Both cart lines share the approach tangent, then separate around the verge.
    const start = arms[stem],
      entry = toward(start, center, 0.42);

    for (const end of arms) {
      if (end === start) continue;
      const exit = toward(end, center, 0.46);
      const curve = new THREE.CubicBezierCurve(
        new THREE.Vector2(start.x, start.y),
        new THREE.Vector2(entry.x, entry.y),
        new THREE.Vector2(exit.x, exit.y),
        new THREE.Vector2(end.x, end.y),
      );

      trace(id, curve.getPoints(12), radius * 0.91, 0);
    }

    stroke(center, center, 1.03, 3);
  }

  for (let id = 0; id < tiles.length; id++) {
    const x = id % width,
      y = Math.floor(id / width);
    const center = centers[id];
    if (!main(id) && !lane(id)) continue;
    const channel = main(id) ? 0 : sidePath(id) ? 2 : 1;
    const radius = roadRadiusAt(level, id);
    const arms: Point[] = [];
    const neighbors: number[] = [];

    for (const [dx, dy] of directions) {
      const next = at(x + dx, y + dy);
      if (
        [id, next].some(
          (cell) =>
            tiles[cell] === 'bridge' &&
            bridgeAxes.has(cell) &&
            bridgeAxes.get(cell) !== Boolean(dx),
        )
      )
        continue;

      let joins = main(next) || lane(next);
      if (joins && main(id) !== main(next) && !lane(main(id) ? id : next)) {
        // Parallel streets get a junction at the end of the block.
        const tx = Math.abs(dy),
          ty = Math.abs(dx);
        const beyond = at(x + tx, y + ty);
        const alongside = at(x + dx + tx, y + dy + ty);
        joins = !(main(id) ? main(beyond) && lane(alongside) : lane(beyond) && main(alongside));
      }

      if (!joins && main(id) && tiles[next] === 'water' && main(at(x - dx, y - dy))) {
        let span = 2;
        while (span <= 24 && tiles[at(x + dx * span, y + dy * span)] === 'water') span++;
        joins = main(at(x + dx * span, y + dy * span));
      }

      if (joins) {
        if (main(id) && !main(next) && lane(next)) {
          stroke(center, center, 0.66, 3);
          continue;
        }
        const fork = survey[id].length >= 3;
        const nextFork = survey[next]?.length >= 3;
        const reach = fork && !nextFork ? 0.88 : !fork && nextFork ? 0.12 : 0.5;
        arms.push(
          main(id) && main(next)
            ? toward(center, centers[next], reach)
            : halfway(center, centers[next]),
        );
        neighbors.push(next);

        if (!main(id) && main(next)) {
          const apron = {
            x: center.x * 0.1 + centers[next].x * 0.9,
            y: center.y * 0.1 + centers[next].y * 0.9,
          };
          trace(id, [halfway(center, centers[next]), apron], radius * 1.18, channel);
        }
      }
    }

    if (main(id) && arms.length === 3 && survey[id].length === 3) {
      cartFork(id, arms, radius);
    } else if (arms.length === 2) {
      trace(id, bend(arms[0], center, arms[1]), radius, channel);
    } else if (!main(id) && arms.length === 1 && !fronts.has(id)) {
      const tip = halfway(arms[0], center);
      const middle = halfway(arms[0], tip);
      trace(id, [arms[0], middle], radius * 0.78, channel);
      trace(id, [middle, tip], radius * 0.4, channel);
    } else if (arms.length >= 3 && (!main(id) || survey[id].length === 4)) {
      let pair = [0, 1],
        bestScore = -Infinity;

      for (let i = 0; i < arms.length; i++)
        for (let j = i + 1; j < arms.length; j++) {
          const ax = arms[i].x - center.x,
            ay = arms[i].y - center.y;
          const bx = arms[j].x - center.x,
            by = arms[j].y - center.y;
          const cosine =
            (ax * bx + ay * by) / Math.max(0.0001, Math.hypot(ax, ay) * Math.hypot(bx, by));
          const streets = Number(!sidePath(neighbors[i])) + Number(!sidePath(neighbors[j]));
          const score = (channel === 1 ? 2 * streets : 0) - cosine;

          if (score > bestScore) {
            bestScore = score;
            pair = [i, j];
          }
        }

      const trunk = bend(arms[pair[0]], center, arms[pair[1]]);
      trace(id, trunk, radius, channel);
      let join = 2;
      arms.forEach((arm, i) => {
        if (pair.includes(i)) return;
        const side = sidePath(neighbors[i]);
        trace(
          id,
          bend(arm, halfway(arm, center), trunk[join]),
          side ? laneWidth(neighbors[i]) * 0.89 : radius * 0.9,
          side ? 2 : channel,
        );

        join = 4;
      });

      if (main(id)) stroke(center, center, 1.03, 3);
    } else {
      for (const arm of arms) trace(id, [center, arm], radius, channel);
      if (arms.length === 0) stroke(center, center, radius, channel);
      if (main(id)) stroke(center, center, 0.91, 3);
    }
  }

  for (const { id, road, dx, dy } of entrances) {
    const kind = level.villagePlots?.[id]?.kind;
    const offset =
      villageDoorOffset(kind ?? (id % 5 !== 0 && id % 3 === 0 ? 'cottage' : undefined)) / 2;
    const sill = {
      x: centers[id].x + 0.25 * dx + dy * offset,
      y: centers[id].y + 0.25 * dy - dx * offset,
    };
    let end = centers[road];
    let nearest = Infinity;

    for (const run of pavingRuns.get(road) ?? []) {
      for (const p of run.points) {
        const distance = Math.hypot(p.x - sill.x, p.y - sill.y);
        if (distance < nearest) {
          end = p;
          nearest = distance;
        }
      }
    }

    const turn = { x: sill.x + 0.46 * dx, y: sill.y + 0.46 * dy };
    stroke(sill, sill, 0.12, 1);
    trace(id, bend(sill, turn, end), 0.085, 2, true);
  }

  const texture = new THREE.DataTexture(data, stride, rows);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const wear = new Uint8Array(stride * rows * 2);
  const smooth = THREE.MathUtils.smoothstep;

  for (let i = 0; i < stride * rows; i++) {
    const mainRoad = data[i * 4] / 255;
    const street = data[i * 4 + 1] / 255;
    const footpath = data[i * 4 + 2] / 255;
    const route = Math.max(mainRoad, street, footpath);
    if (route === 0) continue;
    const x = (((i % stride) + 0.5) * 2) / resolution;
    const z = ((Math.floor(i / stride) + 0.5) * 2) / resolution;
    const patch =
      0.62 * soilNoise(x * 1.35, z * 1.35, seed) + 0.38 * soilNoise(x * 3.7, z * 3.7, seed + 31);
    const traffic = smooth(route, 0.15, 0.85);
    const edge = (patch - 0.5) * 0.36 * (1 - traffic * 0.4);
    const setting = soilNoise(x * 0.85, z * 0.85, seed + 147);
    const junction = data[i * 4 + 3] / 255;
    const crown =
      smooth(mainRoad, 0.77, 0.98) *
      (1 - smooth(junction, 0.12, 0.58)) *
      (1 - smooth(street, 0.1, 0.5));
    const sod = smooth(0.65 * soilNoise(x * 0.3, z * 0.3, seed + 51) + 0.35 * setting, 0.44, 0.69);
    const grassBank = smooth(0.62 * setting + 0.38 * patch, 0.24, 0.73);
    const shoulder =
      (1 - smooth(mainRoad, 0.52, 0.81)) * (0.1 + 0.2 * smooth(junction, 0.08, 0.68)) * grassBank;
    const packed =
      smooth(Math.max(mainRoad - shoulder, street) + edge, 0.26, 0.47) * (1 - 0.62 * crown * sod);
    const faint = smooth(footpath + edge, 0.25, 0.76) * (0.38 + 0.36 * setting);
    const soil = Math.max(packed, faint);
    const buried = smooth(mainRoad, 0.22, 0.82) * (0.2 + 0.38 * setting);
    const repairs = smooth(
      0.72 * soilNoise(x * 0.68, z * 0.68, seed + 697) + 0.28 * setting,
      0.32,
      0.67,
    );
    const paving =
      smooth(street + (patch - 0.5) * 0.32 - buried, 0.27, 0.75) * (0.47 + 0.51 * repairs);
    const remnants = smooth(footpath - buried, 0.4, 0.83) * (0.06 + 0.38 * repairs);
    wear[i * 2] = Math.round(255 * soil);
    wear[i * 2 + 1] = Math.round(255 * Math.max(paving, remnants));
  }

  const wearTexture = new THREE.DataTexture(wear, stride, rows, THREE.RGFormat);
  wearTexture.minFilter = wearTexture.magFilter = THREE.LinearFilter;
  wearTexture.needsUpdate = true;

  function wearAt(wx: number, wz: number, channel: 0 | 1) {
    const x = (wx * resolution) / 2 - 0.5;
    const z = (wz * resolution) / 2 - 0.5;
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    if (ix < 0 || iz < 0 || ix + 1 >= stride || iz + 1 >= rows) return 0;
    const i = (iz * stride + ix) * 2 + channel;

    return (
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(wear[i], wear[i + 2], x - ix),
        THREE.MathUtils.lerp(wear[i + stride * 2], wear[i + stride * 2 + 2], x - ix),
        z - iz,
      ) / 255
    );
  }

  function coverage(wx: number, wz: number) {
    const x = wx * 0.5 * resolution - 0.5;
    const y = wz * 0.5 * resolution - 0.5;
    const ix = Math.floor(x),
      iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix + 1 >= stride || iy + 1 >= rows) return 0;
    const strength = (i: number) => Math.max(data[i], data[i + 1], data[i + 2]) / 255;
    const i = (iy * stride + ix) * 4;

    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(strength(i), strength(i + 4), x - ix),
      THREE.MathUtils.lerp(strength(i + stride * 4), strength(i + stride * 4 + 4), x - ix),
      y - iy,
    );
  }

  const roadApproach: RoadApproach = (bank, horizontal, along, cross) => {
    const at = along / WORLD_UNITS_PER_TILE;
    const across = cross / WORLD_UNITS_PER_TILE;
    const step = horizontal ? 1 : width;
    const axis = horizontal ? 'x' : 'y';
    const sideAxis = horizontal ? 'y' : 'x';
    const sign = horizontal ? 1 : -1;
    let best: ReturnType<RoadApproach>;
    let nearest = 0.64;

    for (const id of [bank, bank - step, bank + step]) {
      if (horizontal && Math.floor(id / width) !== Math.floor(bank / width)) continue;

      for (const run of bankRoads.get(id) ?? []) {
        for (let i = 1; i < run.length; i++) {
          const a = run[i - 1],
            b = run[i],
            span = b[axis] - a[axis];
          if (Math.abs(span) < 0.0001) continue;
          const t = (at - a[axis]) / span;
          if (t < 0 || t > 1) continue;

          const offset = THREE.MathUtils.lerp(a[sideAxis], b[sideAxis], t) - across;
          if (Math.abs(offset) >= nearest) continue;
          nearest = Math.abs(offset);
          best = {
            side: sign * offset * WORLD_UNITS_PER_TILE,
            slope: (sign * (b[sideAxis] - a[sideAxis])) / span,
          };
        }
      }
    }

    return best;
  };

  return { texture, coverage, wearTexture, wearAt, pavingRuns, roadApproach };
}
