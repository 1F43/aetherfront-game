// Turn a seed into terrain, river crossings and a road network for both armies.

import { cascadeProfiles, cascadeWidth, springStart, streamBend } from './three/cascadeProfile';
import { diamondSquare } from './vendor/diamondSquare';
import { cheapestRoute } from './realmRoutes';
import { spaceGroves } from './groveSpacing';
import type { Biome, LevelData, TileType } from './types';
import { regionalBridges } from './bridgeDesigns';
import { BUILDING_STATS } from './constants';
import { solidTerrain } from './landscape';
import { computeSectorMap } from './levels';
import { placeVillages, siteRoadsideFlags } from './villages';
import { placeLandforms } from './landforms';

export const regions = {
  forest: 'Alderwood Vale',
  winter: 'Frostmere',
  lava: 'Cinder March',
  desert: 'Amber Dunes',
  falls: 'Mistfall Reach',
  mountains: 'Greyspire Pass',
} as const;

type Region = keyof typeof regions;
const biomes: Record<Region, Biome> = {
  forest: 'desert',
  winter: 'arctic',
  lava: 'volcanic',
  desert: 'industrial',
  falls: 'desert',
  mountains: 'industrial',
};

export const sizes = { Compact: 36, Standard: 48, Grand: 64, Vast: 88, Dominion: 120 };

export const regionFor = (level: LevelData): Region =>
  level.region ??
  ({ desert: 'forest', volcanic: 'lava', arctic: 'winter', industrial: 'mountains' } as const)[
    level.biome
  ];

const terrainProfiles = {
  forest: { river: 1.45, lake: 0.07, stone: 0.83, trees: 0.65 },
  winter: { river: 1.5, lake: 0.12, stone: 0.67, trees: 0.64 },
  lava: { river: 2.05, lake: 0.09, stone: 0.62, trees: 0.87 },
  desert: { river: 0.9, lake: 0.051, stone: 0.68, trees: 0.8 },
  falls: { river: 1.48, lake: 0.132, stone: 0.65, trees: 0.39 },
  mountains: { river: 1.25, lake: 0.069, stone: 0.58, trees: 0.64 },
};

function terrainNoise(x: number, y: number, seed: number) {
  const col = Math.floor(x);
  const row = Math.floor(y);

  const hash = (a: number, b: number) => {
    const n = Math.imul(a, 1597334677) ^ Math.imul(b, 3812015801) ^ seed;
    return ((Math.imul(n ^ (n >>> 15), 2246822519) ^ (n >>> 13)) >>> 0) / 4294967296;
  };

  const blend = (a: number, b: number, t: number) => a + (b - a) * t * t * (3 - 2 * t);
  return blend(
    blend(hash(col, row), hash(col + 1, row), x - col),
    blend(hash(col, row + 1), hash(col + 1, row + 1), x - col),
    y - row,
  );
}

export function generateRealm(
  base: LevelData,
  region = regionFor(base),
  width = base.region ? base.width : sizes.Standard,
  seed = crypto.getRandomValues(new Uint32Array(1))[0],
): LevelData {
  // Retries must be deterministic for the same seed.
  let candidateSeed = seed >>> 0;
  for (;;) {
    const level = generateCandidate(base, region, width, candidateSeed);
    if (level) return level;
    candidateSeed = (candidateSeed + 0x9e3779b9) >>> 0;
  }
}

function generateCandidate(
  base: LevelData,
  region: Region,
  width: number,
  seed: number,
): LevelData | undefined {
  let state = seed >>> 0;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const height = Math.round(width * 0.75),
    area = width * height;
  const x = (i: number) => i % width;
  const y = (i: number) => Math.floor(i / width);
  const distance = (a: number, b: number) => Math.hypot(x(a) - x(b), y(a) - y(b));

  const sample = (margin: number) =>
    margin +
    Math.floor(random() * (width - 2 * margin)) +
    width * (margin + Math.floor(random() * (height - 2 * margin)));

  const steps = [1, -1, width, -width];
  const inside = (from: number, to: number) =>
    to >= 0 && to < area && Math.abs(x(to) - x(from)) <= 1;

  function pick(margin: number, score: (i: number) => number) {
    let best = sample(margin),
      maximum = -Infinity;

    for (let n = 0; n < 160; n++) {
      const i = sample(margin),
        value = score(i);
      if (value > maximum) {
        best = i;
        maximum = value;
      }
    }

    return best;
  }

  const field = diamondSquare(width, height, random);
  const low = Math.min(...field);
  const range = Math.max(...field) - low || 1;
  const profile = terrainProfiles[region];
  const scale = Math.sqrt(width / 48);

  const elevations = Array.from(field, (value, i) => {
    const hill = (value - low) / range;
    if (region !== 'falls') return hill;
    const fold = x(i) * 0.087 + y(i) * 0.064 + 1.55 * terrainNoise(x(i) / 12, y(i) / 12, seed);
    const spur = 0.5 + 0.5 * Math.cos(fold * Math.PI);

    return 0.58 * hill + 0.42 * spur * spur;
  });

  const tiles: TileType[] = elevations.map((e, i) => {
    const grove = terrainNoise(x(i) / (6 * scale), y(i) / (5 * scale), seed + 1651);
    if (e > profile.stone + 0.03) return 'rock';
    return grove > profile.trees ? 'forest' : 'ground';
  });
  const protectedCliff = new Set<number>();
  const directions = new Map<number, boolean>();

  const level: LevelData = {
    ...base,
    region,
    biome: biomes[region],
    name: regions[region],
    width,
    height,
    tiles,
    landscapeSeed: seed,
    elevations,
    waterfalls: [],
    headwaterCells: [],
    riverPaths: [],
    orchardCells: undefined,
    villagePlots: undefined,
    villageLanes: undefined,
    villageYards: undefined,
    villageBeds: undefined,
    units: [],
    buildings: [],
    sectors: [],
    barrels: [],
    sectorMap: [],
    briefing:
      'Your citadel earns gold. Claim inhabited villages for their income. Train an army and break the Crimson Citadel.',
  };

  function disk(center: number, radius: number, paint: (id: number) => void) {
    for (
      let row = Math.max(0, y(center) - Math.ceil(radius));
      row <= Math.min(height - 1, y(center) + radius);
      row++
    )
      for (
        let col = Math.max(0, x(center) - Math.ceil(radius));
        col <= Math.min(width - 1, x(center) + radius);
        col++
      ) {
        const i = row * width + col;
        if (distance(i, center) <= radius) paint(i);
      }
  }

  const source = pick(7, (i) => elevations[i] + random() * 0.6);
  const edge = Array.from({ length: area }, (_, i) => i).filter(
    (i) => !x(i) || !y(i) || x(i) === width - 1 || y(i) === height - 1,
  );

  const outlet = edge.reduce(
    (best, i) => {
      const score = distance(source, i) / width - elevations[i] * 0.7 + random() * 0.5;
      return score > best.score ? { i, score } : best;
    },
    { i: 0, score: -Infinity },
  ).i;

  const angle = Math.atan2(y(outlet) - y(source), x(outlet) - x(source)) + (random() - 0.5) * 1.4;
  const dx = Math.cos(angle),
    dy = Math.sin(angle);
  const roughness = Float32Array.from({ length: area }, () => random());

  function channel(from: number, to: number, radius: number) {
    const path = cheapestRoute(area, from, to, (i, visit) => {
      for (const step of steps) {
        const n = i + step;
        if (inside(i, n) && distance(n, source) > 1.5)
          visit(
            n,
            0.55 +
              elevations[n] * 2 +
              Math.max(0, elevations[n] - elevations[i]) * 36 +
              roughness[n] * 0.9,
          );
      }
    });

    if (path.length > 1) level.riverPaths!.push(path);
    path.forEach((i, j) =>
      disk(i, radius * (0.74 + (0.5 * j) / path.length) + roughness[i] * 0.38, (n) => {
        tiles[n] = 'water';
      }),
    );

    return path;
  }

  function waterfall(site: number, dx: number, dy: number, drop: number) {
    const pool = Math.round(x(site) + dx * 3) + width * Math.round(y(site) + dy * 3);
    disk(pool, 2.8 + scale, (n) => {
      tiles[n] = 'water';
    });
    const fall = { x: x(site), y: y(site), dx, dy, height: drop };
    const shape = cascadeProfiles[region];

    disk(site, 7.7, (n) => {
      const ox = (x(n) - x(site)) * 2,
        oy = (y(n) - y(site)) * 2;
      const along = ox * dx + oy * dy;
      const side = ox * dy - oy * dx - streamBend(fall, along, shape);
      const edge = Math.abs(side) - cascadeWidth(fall, along, shape);

      if (along < 4.4 && along > springStart - 0.8 && edge < 0.3) {
        tiles[n] = 'water';
        level.headwaterCells!.push(n);
      } else if (along < 3 && along > springStart - 1 && edge < 2) tiles[n] = 'rock';
      else if (along < 2 && along > springStart - 1.5 && edge < 4 && tiles[n] === 'rock')
        tiles[n] = 'ground';

      if (along > springStart - 1.5 && along < 6.5 && edge < 2.4) protectedCliff.add(n);
    });

    level.waterfalls!.push(fall);
    return pool;
  }

  const fallHeight = 5.8 + random() * 2.6;
  const pool = Math.round(x(source) + dx * 3) + width * Math.round(y(source) + dy * 3);
  const river = channel(pool, outlet, Math.max(1, profile.river * scale));
  const lakes: number[] = [];

  if (region === 'forest' && river.length) {
    const reaches = width >= 64 ? [0.42, 0.78] : [0.58];

    for (const reach of reaches) {
      const center = river[Math.floor(river.length * reach)];
      const radius = (5 + random() * 1.4) * scale;
      if (lakes.some((other) => distance(other, center) < radius * 1.6)) continue;
      lakes.push(center);

      disk(center, radius * 1.38, (i) => {
        const ox = x(i) - x(center),
          oy = y(i) - y(center);
        const along = ox * dx + oy * dy,
          side = oy * dx - ox * dy;
        const cove = terrainNoise(x(i) / 4, y(i) / 4, seed + 85);
        if (Math.hypot(along / 1.19, side / 0.83) < radius * (0.9 + 0.25 * cove))
          tiles[i] = 'water';
      });
    }
  }

  const branches =
    region === 'falls' ? (width >= 64 ? 2 : 1) : Number(river.length > 6 && random() < 0.75);

  for (let b = 0; b < branches && river.length > 6; b++) {
    const spring = pick(6, (i) => {
      const separation = Math.min(
        distance(i, source),
        ...level.waterfalls!.map((f) => Math.hypot(x(i) - f.x, y(i) - f.y)),
      );
      if (region === 'falls' && separation < 11) return -Infinity;

      return (
        Math.min(separation, distance(i, outlet)) / width + elevations[i] * 0.45 + random() * 0.4
      );
    });

    const join = river[Math.floor(river.length * (0.3 + random() * 0.5))];
    const bearing = Math.atan2(y(join) - y(spring), x(join) - x(spring));
    const branch =
      region === 'falls' || (width >= 48 && distance(spring, source) > 12 && random() < 0.35)
        ? waterfall(spring, Math.cos(bearing), Math.sin(bearing), 4.8 + random() * 2.1)
        : spring;
    channel(branch, join, Math.max(0.62, profile.river * scale * 0.58));
  }

  waterfall(source, dx, dy, fallHeight);

  const reserved = new Set<number>();

  function buildBase(team: 'blue' | 'red', other?: number) {
    const gate = pick(5, (i) => {
      if (
        level.waterfalls!.some((f) => Math.hypot(f.x - x(i), f.y - y(i)) < 9) ||
        (other !== undefined && distance(i, other) < 10)
      )
        return -1e6 + distance(i, source);

      for (let row = -4; row <= 4; row++)
        for (let col = -4; col <= 4; col++)
          if (protectedCliff.has(i + row * width + col)) return -Infinity;

      let wet = 0;
      for (let row = -4; row <= 4; row++)
        for (let col = -4; col <= 4; col++) wet += Number(tiles[i + row * width + col] === 'water');
      return (
        (other === undefined ? 0 : (distance(other, i) / width) * 7) + random() * 2 - wet * 0.24
      );
    });

    for (let row = -4; row <= 4; row++)
      for (let col = -4; col <= 4; col++) tiles[gate + row * width + col] = 'ground';
    const left = random() < 0.5,
      bx = x(gate) + (left ? -4 : 1);

    for (const [kind, row, h] of [
      ['fort', y(gate), 3],
      ['robot_factory', y(gate) - 4, 2],
    ] as const) {
      level.buildings.push({
        id: team + (kind === 'fort' ? 'keep' : 'hall'),
        team,
        kind,
        tileX: bx,
        tileY: row,
      });

      for (let cy = row; cy < row + h; cy++)
        for (let cx = bx; cx < bx + 3; cx++) reserved.add(cy * width + cx);
    }

    level.sectors.push({
      id: team === 'blue' ? 1 : 2,
      name: team === 'blue' ? 'Sapphire Gate' : 'Crimson Gate',
      initialTeam: team,
      flagTileX: x(gate),
      flagTileY: y(gate),
    });

    for (const [j, kind] of (['grunt', 'grunt', 'sniper', 'light_tank'] as const).entries())
      level.units.push({
        id: team + j,
        team: j === 3 ? 'neutral' : team,
        kind,
        tileX: x(gate) + (left ? 1 : -1),
        tileY: y(gate) + j - 1,
      });

    return gate;
  }

  const blue = buildBase('blue'),
    red = buildBase('red', blue);
  const nodes = [blue, red];
  const count =
    region === 'forest'
      ? 4 + Math.floor(width / 36)
      : 2 + Math.floor(random() * Math.max(2, width / 28));

  for (let n = 0; n < count; n++) {
    const site = pick(3, (i) => {
      if (tiles[i] === 'water' || protectedCliff.has(i) || reserved.has(i)) return -Infinity;
      const lakeside = lakes.length
        ? Math.max(
            0,
            1 -
              Math.abs(Math.min(...lakes.map((lake) => distance(lake, i))) - 8 * scale) /
                (6 * scale),
          )
        : 0;

      return (
        Math.min(...nodes.map((other) => distance(i, other))) +
        lakeside * 3 +
        random() * width * 0.09
      );
    });

    nodes.push(site);
    tiles[site] = 'ground';
    level.sectors.push({
      id: n + 3,
      name: [
        'Alder Market',
        'Bellford',
        'Westmere',
        'High Tor',
        'Ashford',
        'Stillwater',
        'Cider Landing',
      ][n],
      initialTeam: 'neutral',
      flagTileX: x(site),
      flagTileY: y(site),
    });
  }

  function bankPenalty(bank: number, step: number) {
    const side = Math.abs(step) === 1 ? width : 1;
    const wet = (from: number, to: number) =>
      !inside(from, to) || tiles[to] === 'water' || tiles[to] === 'bridge';
    return (
      Number(wet(bank, bank - step)) * 5 +
      Number(wet(bank, bank - side)) +
      Number(wet(bank, bank + side))
    );
  }

  function road(from: number, to: number) {
    const route = cheapestRoute(area, from, to, (i, visit) => {
      for (const step of steps) {
        // Cross the whole river in one step so a bridge can't turn halfway across.
        let n = i + step,
          span = 0;

        while (inside(n - step, n) && (tiles[n] === 'water' || tiles[n] === 'bridge')) {
          if (
            protectedCliff.has(n) ||
            (directions.has(n) && directions.get(n) !== (Math.abs(step) === 1))
          )
            break;
          span++;
          n += step;
        }

        if (
          !inside(n - step, n) ||
          reserved.has(n) ||
          protectedCliff.has(n) ||
          tiles[n] === 'water' ||
          tiles[n] === 'bridge'
        )
          continue;

        const surface = tiles[n];

        // Reusing a bridge costs less than finding two new landings.
        const crossing = !span
          ? 0
          : directions.has(i + step)
            ? span * 0.65
            : 2.5 + span * 2.1 + bankPenalty(i, step) + bankPenalty(n, -step);

        visit(
          n,
          (surface === 'road' ? 0.65 : surface === 'rock' ? 4 : surface === 'forest' ? 2 : 1) +
            roughness[n] +
            crossing,
        );
      }
    });

    for (let j = 0; j < route.length; j++) {
      const end = route[j];
      tiles[end] = 'road';
      if (!j) continue;
      const start = route[j - 1];
      const step = (x(start) === x(end) ? width : 1) * Math.sign(end - start);

      for (let i = start + step; i !== end; i += step) {
        tiles[i] = 'bridge';
        directions.set(i, Math.abs(step) === 1);
      }
    }
  }

  // Join each settlement to the network, then add a second route between the bases.
  for (let j = 2; j < nodes.length; j++) {
    const connected = [blue, ...nodes.slice(2, j)];
    road(
      nodes[j],
      connected.reduce((a, b) => (distance(nodes[j], a) < distance(nodes[j], b) ? a : b)),
    );
  }

  const towns = nodes.slice(2).sort((a, b) => distance(red, a) - distance(red, b));
  road(red, towns[0]);
  road(red, towns[towns.length - 1]);
  if (!directions.size) {
    const crossings: { a: number; b: number; score: number }[] = [];

    for (let i = 0; i < area; i++)
      for (const step of [1, width]) {
        if (tiles[i] === 'water' || reserved.has(i) || protectedCliff.has(i)) continue;
        let n = i + step;
        while (inside(n - step, n) && tiles[n] === 'water' && !protectedCliff.has(n)) n += step;
        if (
          n !== i + step &&
          inside(n - step, n) &&
          tiles[n] !== 'water' &&
          !reserved.has(n) &&
          !protectedCliff.has(n)
        ) {
          const run = (n - i) / step - 1;
          const score =
            bankPenalty(i, step) +
            bankPenalty(n, -step) +
            Math.abs(run - 3) * 0.75 +
            Math.min(...nodes.map((node) => distance(node, i))) * 0.12 +
            random() * 2;

          crossings.push({ a: i, b: n, score });
        }
      }

    if (crossings.length) {
      const { a, b } = crossings.reduce((best, next) => (next.score < best.score ? next : best));
      const step = x(a) === x(b) ? width : 1;

      for (let i = a + step; i < b; i += step) {
        tiles[i] = 'bridge';
        directions.set(i, step === 1);
      }

      for (const bank of [a, b]) {
        tiles[bank] = 'road';
        road(
          bank,
          nodes.reduce((p, q) => (distance(bank, p) < distance(bank, q) ? p : q)),
        );
      }
    }
  }

  level.bridgeDirections = [...directions];
  const bridgeStyle = regionalBridges[regions[region]].style;
  level.bridgeStyles = Object.fromEntries(
    [...directions.keys()].map((cell) => [cell, bridgeStyle]),
  );
  placeVillages(
    level,
    level.sectors.slice(2).map((s) => [s.flagTileX, s.flagTileY, s]),
  );
  siteRoadsideFlags(level);
  spaceGroves(tiles, width, random, region === 'falls' ? 2 : 5);

  if (region === 'forest' || region === 'falls') {
    const occupied = new Set([
      ...reserved,
      ...(level.villageYards ?? []),
      ...level.sectors.map((s) => s.flagTileY * width + s.flagTileX),
      ...level.units.map((u) => u.tileY * width + u.tileX),
      ...Object.keys(level.villageBeds ?? {}).map(Number),
    ]);

    if (region === 'forest') {
      level.orchardCells = [];

      for (const [cell, plot] of Object.entries(level.villagePlots ?? {})) {
        if (plot.kind !== 'farmhouse') continue;
        const farm = Number(cell);

        for (const step of steps) {
          const row = [2, 4, 6].map((offset) => farm + offset * step);
          if (
            !row.every(
              (i, j) =>
                i >= 0 &&
                i < area &&
                distance(i, farm) === 2 * j + 2 &&
                !occupied.has(i) &&
                !protectedCliff.has(i) &&
                tiles[i] === 'ground',
            )
          )
            continue;

          for (const i of row) tiles[i] = 'forest';
          level.orchardCells.push(...row);
          break;
        }
      }
    } else {
      let best = Infinity;
      let mill: { cell: number; facing: number; waterwheelFacing: number } | undefined;

      for (let i = 0; i < area; i++) {
        if (
          (tiles[i] !== 'ground' && tiles[i] !== 'forest') ||
          occupied.has(i) ||
          protectedCliff.has(i)
        )
          continue;

        const adjacent = steps.filter((step) => inside(i, i + step));
        const bank = adjacent.find((step) => tiles[i + step] === 'water');
        const lane = adjacent.find(
          (step) => tiles[i + step] === 'road' || tiles[i + step] === 'lane',
        );
        if (!bank || !lane) continue;

        const score = Math.min(...level.waterfalls!.map((f) => Math.hypot(x(i) - f.x, y(i) - f.y)));
        if (score >= best) continue;
        best = score;
        const facing = (step: number) => Math.atan2(x(i + step) - x(i), y(i + step) - y(i));
        mill = { cell: i, facing: facing(lane), waterwheelFacing: facing(bank) };
      }

      if (mill) {
        const { cell, facing, waterwheelFacing } = mill;
        tiles[cell] = 'village';
        level.villagePlots![cell] = { kind: 'mill', facing, waterwheelFacing };
      }
    }
  }

  for (const [cell, horizontal] of directions) {
    const step = horizontal ? 1 : width;

    for (const bank of [cell - step, cell + step]) {
      if (!inside(cell, bank) || directions.has(bank)) continue;

      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const col = x(bank) + dx,
            row = y(bank) + dy;
          const i = row * width + col;
          if (col >= 0 && col < width && row >= 0 && row < height && tiles[i] === 'forest')
            tiles[i] = 'ground';
        }
    }
  }

  placeLandforms(level, reserved, protectedCliff, random);
  const passable = (i: number) => !reserved.has(i) && !solidTerrain(tiles[i]);
  const seen = new Set([blue]),
    queue = [blue];

  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    for (const step of steps) {
      const n = i + step;
      if (inside(i, n) && !seen.has(n) && passable(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }

  if (
    !directions.size ||
    level.sectors.some((s) => !seen.has(s.flagTileY * width + s.flagTileX)) ||
    level.units.some((u) => !seen.has(u.tileY * width + u.tileX))
  )
    return;

  for (const [i, horizontal] of directions) {
    const step = horizontal ? 1 : width;
    for (const n of [i - step, i + step]) {
      if (!inside(i, n) || !seen.has(n) || (directions.has(n) && directions.get(n) !== horizontal))
        return;
    }
  }

  level.sectorMap = computeSectorMap(width, height, level.sectors);

  for (const b of level.buildings) {
    const { wTiles, hTiles } = BUILDING_STATS[b.kind];
    for (let dy = 0; dy < hTiles; dy++)
      for (let dx = 0; dx < wTiles; dx++)
        level.sectorMap[(b.tileY + dy) * width + b.tileX + dx] = b.team === 'blue' ? 1 : 2;
  }

  return level;
}
