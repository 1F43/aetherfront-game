// Try street layouts around each settlement and keep the best fit.

import { BUILDING_STATS } from './constants';
import type { LevelData, SectorDefinition, VillagePlot, VillageBed } from './types';

type Point = readonly [number, number];
type Anchor = readonly [number, number, SectorDefinition?];
const plans = [
  ['.ycb.y...', '.f+++p.c.', '..+y+ih..', '.=======.', '.cqo+gmy.', '..y.+.y..'],
  ['.y.c.ip..', '.=======.', '.f+qoh+w.', '..+y.c+..', '.g+++++m.', '..y.c.y..'],
  ['...+.y...', '.c.+i.yc.', '.=======.', '.f.+oqy-.', '...+g---.', '...p.ywm.'],
  ['..y.c.i..', '..f.====.', '.====o-..', '.c+.yq--.', '..+g.ypw.'],
  ['.c.y.i.', '======.', '.f+oqc.', '..+g.y.', '..+p...'],
];

const kinds: Record<string, VillagePlot['kind']> = {
  c: 'cottage',
  f: 'farmhouse',
  i: 'hall',
  p: 'chapel',
  g: 'granary',
  m: 'mill',
  w: 'workshop',
  b: 'bakehouse',
  q: 'well',
  h: 'market',
};

const ring: Point[] = [
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
];

const cardinal = ring.filter((_, index) => index % 2 === 0);
const layouts = plans.map((rows) =>
  rows.flatMap((row, y) =>
    [...row].flatMap((mark, x) =>
      mark === '.' ? [] : [{ mark, u: x - Math.floor(row.length / 2), v: y - 2 }],
    ),
  ),
);

export const villageStreetWidth = 0.188;
const pavement: Record<string, number> = { '=': villageStreetWidth, '+': 0.169, '-': 0.143 };

function cellIndex(width: number, height: number, x: number, y: number) {
  return x >= 0 && y >= 0 && x < width && y < height ? y * width + x : -1;
}

function buildingTiles(level: LevelData, margin: number) {
  const cells = new Set<number>();

  for (const building of level.buildings) {
    const { wTiles, hTiles } = BUILDING_STATS[building.kind];
    for (let dy = -margin; dy < hTiles + margin; dy++) {
      for (let dx = -margin; dx < wTiles + margin; dx++) {
        cells.add(cellIndex(level.width, level.height, building.tileX + dx, building.tileY + dy));
      }
    }
  }

  return cells;
}

export function placeVillages(level: LevelData, anchors: readonly Anchor[]) {
  const { width, height, tiles } = level;
  const villagePlots = (level.villagePlots ??= {});
  const villageLanes = (level.villageLanes ??= {});
  const villageYards = (level.villageYards ??= []);
  const beds = (level.villageBeds ??= {});
  const occupied = buildingTiles(level, 0);
  const reserved = buildingTiles(level, 1);
  const index = (x: number, y: number) => cellIndex(width, height, x, y);
  const greenSpaces = new Set(
    level.sectors.map((sector) => index(sector.flagTileX, sector.flagTileY)),
  );

  for (const { tileX, tileY } of [...level.units, ...level.barrels])
    reserved.add(index(tileX, tileY));
  for (const { flagTileX, flagTileY } of level.sectors) reserved.add(index(flagTileX, flagTileY));
  for (const barrel of level.barrels)
    if (barrel.kind === 'deadfall') occupied.add(index(barrel.tileX, barrel.tileY));

  const openForLane = (id: number) =>
    !occupied.has(id) &&
    (tiles[id] === 'road' ||
      (!greenSpaces.has(id) && (tiles[id] === 'ground' || tiles[id] === 'forest')));

  const openForYard = (id: number) =>
    !reserved.has(id) && (tiles[id] === 'ground' || tiles[id] === 'forest');

  function fits(
    x: number,
    y: number,
    lanes: Map<number, number>,
    buildings: Map<number, VillagePlot>,
  ) {
    const id = index(x, y);
    if (!openForYard(id)) return false;
    if (tiles[id] === 'forest') return true;
    const open = ring.map(([dx, dy]) => {
      const adjacent = index(x + dx, y + dy);
      return (
        !occupied.has(adjacent) &&
        !buildings.has(adjacent) &&
        (lanes.has(adjacent) || ['ground', 'road', 'lane', 'bridge'].includes(tiles[adjacent]))
      );
    });

    const start = open.findIndex((passable, i) => passable && i % 2 === 0);
    if (start < 0) return false;
    let reached = 1;

    for (const step of [-1, 1]) {
      let at = (start + step + 8) % 8;
      while (at !== start && open[at]) {
        if (at % 2 === 0) reached++;
        at = (at + step + 8) % 8;
      }
      if (at === start) return true;
    }

    return reached === open.filter((passable, i) => passable && i % 2 === 0).length;
  }

  const centers: Point[] = [];
  anchors.forEach(([anchorX, anchorY, flag], order) => {
    // Keep trial layouts separate so a rejected street can't block the next one.
    let best:
      | {
          x: number;
          y: number;
          score: number;
          common: number;
          yards: number[];
          lanes: Map<number, number>;
          buildings: Map<number, VillagePlot>;
        }
      | undefined;

    const seed = (level.landscapeSeed ?? 0) + order;
    const mirror = seed % 2 ? -1 : 1;
    const radius = 11;

    for (let y = Math.max(2, anchorY - radius); y <= Math.min(height - 3, anchorY + radius); y++) {
      for (let x = Math.max(2, anchorX - radius); x <= Math.min(width - 3, anchorX + radius); x++) {
        if (centers.some(([cx, cy]) => Math.max(Math.abs(cx - x), Math.abs(cy - y)) < 8)) continue;

        // Skip sites that can't beat the current layout even with a perfect score.
        if (best && 22 - Math.hypot(x - anchorX, y - anchorY) * 0.8 <= best.score) continue;

        for (const [ax, ay] of cardinal) {
          const bx = -ay * mirror;
          const by = ax * mirror;

          for (const [variant, layout] of layouts.entries()) {
            const cells = layout.map(({ mark, u, v }) => {
              const col = x + u * ax + v * bx;
              const row = y + u * ay + v * by;
              return { mark, col, row, id: index(col, row) };
            });
            const common = cells.find((cell) => cell.mark === 'o')!.id;
            if (!openForYard(common)) continue;

            const main = cells.filter((cell) => cell.mark === '=');
            const side = cells.filter((cell) => cell.mark === '+');
            const spur = cells.filter((cell) => cell.mark === '-');
            if (
              !main.every((cell) => openForLane(cell.id)) ||
              !side.every((cell) => openForLane(cell.id)) ||
              main.filter((cell) => tiles[cell.id] !== 'road').length < 4 ||
              side.filter((cell) => tiles[cell.id] !== 'road').length < 2
            )
              continue;

            const roadLinks = [...main, ...side].filter(
              ({ id, col, row }) =>
                tiles[id] === 'road' ||
                cardinal.some(([dx, dy]) => tiles[index(col + dx, row + dy)] === 'road'),
            ).length;
            if (!roadLinks) continue;

            const thirdLane =
              spur.length > 0 &&
              spur.every((cell) => openForLane(cell.id) && tiles[cell.id] !== 'road');
            const lanes = new Map(
              [...main, ...side, ...(thirdLane ? spur : [])].map((cell) => [
                cell.id,
                pavement[cell.mark],
              ]),
            );

            const buildings = new Map<number, VillagePlot>();
            const yards = cells
              .filter((cell) => cell.mark === 'y' && openForYard(cell.id))
              .map((cell) => cell.id);
            let primaryFronts = 0;

            for (const { mark, col, row, id } of cells) {
              const kind = mark === 'w' && seed % 3 === 0 ? 'bakehouse' : kinds[mark];
              if (!kind || !fits(col, row, lanes, buildings)) continue;
              let frontage = 0;
              let facing = 0;

              for (const [dx, dy] of cardinal) {
                const neighbor = index(col + dx, row + dy);
                const priority = lanes.get(neighbor) ?? (tiles[neighbor] === 'road' ? 0.1 : 0);
                if (priority <= frontage) continue;
                frontage = priority;
                facing = Math.atan2(dx, dy);
              }

              if (!frontage) continue;
              if (frontage >= pavement['=']) primaryFronts++;
              buildings.set(id, { kind, facing });
            }

            if (buildings.size < 5 || primaryFronts < 3) continue;
            const score =
              buildings.size +
              yards.length * 0.42 +
              Number(thirdLane) * 1.5 +
              Math.min(3, roadLinks) * 0.35 +
              primaryFronts * 0.28 +
              Number(variant === seed % layouts.length) * 3.5 +
              Number([...buildings.values()].some((p) => p.kind === 'well')) * 1.3 -
              Math.hypot(x - anchorX, y - anchorY) * 0.8;

            if (!best || score > best.score)
              best = { x, y, score, common, yards, lanes, buildings };
          }
        }
      }
    }

    if (!best) return;
    if (![...best.buildings.values()].some((p) => p.kind === 'well')) {
      const distance = (id: number) =>
        Math.hypot(
          (id % width) - (best!.common % width),
          Math.floor(id / width) - Math.floor(best!.common / width),
        );

      const site = [...best.buildings]
        .filter(([, p]) => ['granary', 'workshop', 'market', 'chapel', 'mill'].includes(p.kind))
        .sort(([a], [b]) => distance(a) - distance(b))[0];
      if (site) site[1].kind = 'well';
    }

    for (const [id, laneWidth] of best.lanes) {
      villageLanes[id] = laneWidth;
      if (tiles[id] !== 'road') tiles[id] = 'lane';
    }

    for (const [id, plot] of best.buildings) {
      tiles[id] = 'village';
      villagePlots[id] = plot;
    }

    for (const [id, plot] of best.buildings) {
      if (plot.kind !== 'farmhouse' && plot.kind !== 'hall') continue;
      const rightX = Math.round(Math.cos(plot.facing));
      const rightY = -Math.round(Math.sin(plot.facing));

      for (const side of [1, -1]) {
        const col = (id % width) + side * rightX;
        const row = Math.floor(id / width) + side * rightY;
        const wing = index(col, row);
        if (
          wing < 0 ||
          wing === best.common ||
          best.yards.includes(wing) ||
          greenSpaces.has(wing) ||
          !fits(col, row, best.lanes, best.buildings)
        )
          continue;

        if (level.elevations && Math.abs(level.elevations[id] - level.elevations[wing]) > 0.07)
          continue;
        tiles[wing] = 'village';
        reserved.add(wing);
        plot.wingTile = wing;
        break;
      }
    }

    for (const id of [...best.lanes.keys(), ...best.buildings.keys()]) {
      const col = id % width;
      const row = Math.floor(id / width);
      for (const [dx, dy] of cardinal) {
        const neighbor = index(col + dx, row + dy);
        if (tiles[neighbor] === 'forest') tiles[neighbor] = 'ground';
      }
    }

    for (const id of [best.common, ...best.yards]) {
      tiles[id] = 'ground';
      reserved.add(id);
      greenSpaces.add(id);
      villageYards.push(id);
    }

    const entries = [...best.buildings];

    for (const id of best.yards) {
      const nearest = entries.reduce((a, b) => {
        const distance = (n: number) =>
          Math.abs((id % width) - (n % width)) +
          Math.abs(Math.floor(id / width) - Math.floor(n / width));

        return distance(a[0]) <= distance(b[0]) ? a : b;
      });

      beds[id] = { crop: 'flowers', across: Math.abs(Math.cos(nearest[1].facing)) > 0.5 };
    }

    const farms = entries.filter(
      ([, p]) => p.kind === 'farmhouse' || p.kind === 'mill' || p.kind === 'granary',
    );

    for (const [id, plot] of farms.slice(0, 2)) {
      const dx = Math.round(Math.sin(plot.facing));
      const dy = Math.round(Math.cos(plot.facing));
      let count = 0;

      for (const [back, side] of [
        [1, 0],
        [1, 1],
        [1, -1],
        [2, 0],
        [2, 1],
        [0, -1],
        [0, 1],
      ]) {
        const cell = index(
          (id % width) - back * dx + side * dy,
          Math.floor(id / width) - back * dy - side * dx,
        );

        if (
          cell < 0 ||
          cell === best.common ||
          (beds[cell] && !best.yards.includes(cell)) ||
          (beds[cell]?.crop && beds[cell].crop !== 'flowers') ||
          (!best.yards.includes(cell) && !openForYard(cell))
        )
          continue;

        if (level.elevations && Math.abs(level.elevations[id] - level.elevations[cell]) > 0.13)
          continue;
        const crops: VillageBed['crop'][] =
          plot.kind === 'mill' ? ['grain', 'grain', 'fallow'] : ['greens', 'grain', 'greens'];
        beds[cell] = { crop: crops[count], across: dy !== 0 };

        if (!best.yards.includes(cell)) {
          tiles[cell] = 'ground';
          villageYards.push(cell);
          greenSpaces.add(cell);
          reserved.add(cell);
        }

        if (++count === 3) break;
      }
    }

    for (const [id, plot] of entries) {
      if (!['cottage', 'hall', 'farmhouse'].includes(plot.kind)) continue;
      const roll = (Math.imul(id + 1, 2654435761) ^ seed) >>> 0;
      if (roll / 4294967296 > 0.85) continue;
      const dx = Math.round(Math.sin(plot.facing));
      const dy = Math.round(Math.cos(plot.facing));
      const side = roll % 2 ? 1 : -1;
      const col = id % width,
        row = Math.floor(id / width);
      const neighbors = [
        index(col - dx, row - dy),
        index(col + side * dy, row - side * dx),
        index(col - side * dy, row + side * dx),
      ];
      if (neighbors.some((cell) => beds[cell]?.crop === 'flowers')) continue;

      const site = neighbors.find(
        (cell) =>
          openForYard(cell) &&
          tiles[cell] === 'ground' &&
          (!level.elevations || Math.abs(level.elevations[cell] - level.elevations[id]) < 0.12),
      );

      if (site === undefined) continue;
      beds[site] = { crop: 'flowers', across: dy !== 0 };
      villageYards.push(site);
      greenSpaces.add(site);
      reserved.add(site);
    }

    if (flag) {
      flag.flagTileX = best.common % width;
      flag.flagTileY = Math.floor(best.common / width);
    }
    centers.push([best.x, best.y]);
  });
}

export function siteRoadsideFlags(level: LevelData) {
  const { width, height, tiles } = level;
  const occupied = buildingTiles(level, 0);
  for (const { tileX, tileY } of [...level.units, ...level.barrels])
    occupied.add(cellIndex(width, height, tileX, tileY));
  for (const sector of level.sectors)
    occupied.add(cellIndex(width, height, sector.flagTileX, sector.flagTileY));

  for (const sector of level.sectors) {
    const { flagTileX: x, flagTileY: y } = sector;
    const index = cellIndex(width, height, x, y);
    if (tiles[index] !== 'road' && tiles[index] !== 'lane') continue;
    const verge = cardinal
      .map(([dx, dy]) => cellIndex(width, height, x + dx, y + dy))
      .filter((id) => tiles[id] === 'ground' && !occupied.has(id))
      .sort(
        (a, b) => Number(level.villageYards?.includes(b)) - Number(level.villageYards?.includes(a)),
      )[0];

    if (verge === undefined) continue;
    sector.flagTileX = verge % width;
    sector.flagTileY = Math.floor(verge / width);
    occupied.add(verge);
  }
}
