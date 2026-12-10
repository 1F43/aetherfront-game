// Run the villagers' daily routines and track work on new buildings.

import { DAY_SECONDS, TILE_SIZE, UNIT_STATS } from './constants';
import { streetFacing } from './villageFrontage';
import { isTileWalkable } from './navigation';
import { respondToFire } from './firefighting';
import type { GameSimulation, LevelData, Resident, VillageSite } from './types';

export const villageBuildTime = 64;
const residentHealth = 24;

const center = (id: number, width: number) => ({
  x: ((id % width) + 0.5) * TILE_SIZE,
  y: (Math.floor(id / width) + 0.5) * TILE_SIZE,
});

function residentFor(level: LevelData, home: number, village: number, variant: number): Resident {
  const facing = level.villagePlots?.[home]?.facing ?? streetFacing(level, home);
  const resident = {
    id: 'resident_' + home,
    home,
    village,
    sector: level.sectorMap[home],
    facing,
    variant,
    hp: residentHealth,
    returnsAt: 0,
    diedAt: 0,
    activity: 'rest' as Resident['activity'],
    angle: facing,
    ...center(home, level.width),
  };

  Object.assign(resident, routine(resident, level.width, 0));
  return resident;
}

function routine(r: Resident, width: number, time: number) {
  const cycle = (time + r.variant * 2.73) % 22;
  const travel = cycle < 3 ? cycle / 3 : cycle < 14 ? 1 : cycle < 17 ? (17 - cycle) / 3 : 0;
  const activity = cycle < 3 || (cycle >= 14 && cycle < 17) ? 'walk' : cycle < 14 ? 'work' : 'rest';
  const sin = Math.sin(r.facing),
    cos = Math.cos(r.facing);
  const along = (0.56 + 0.07 * travel) * TILE_SIZE;
  const side = (-0.12 + 0.37 * travel) * TILE_SIZE;
  const c = center(r.home, width);

  return {
    x: c.x + along * sin + side * cos,
    y: c.y + along * cos - side * sin,
    activity: activity as Resident['activity'],
    angle:
      r.facing +
      (activity === 'walk' ? (cycle < 3 ? 1.05 : -2.09) : activity === 'work' ? 0.36 : -0.54),
  };
}

function addTarget(sim: GameSimulation, id: number) {
  sim.barrels.push({
    id: 'plot_' + sim.nextEntityId++,
    terrainTile: id,
    ...center(id, sim.level.width),
    hp: 110,
    exploded: false,
  });
}

export function populateVillages(sim: GameSimulation) {
  const level = sim.level;
  const wings = new Set(Object.values(level.villagePlots ?? {}).map((p) => p.wingTile));
  const lots = level.tiles.flatMap((t, i) => (t === 'village' && !wings.has(i) ? [i] : []));
  const remaining = new Set(lots);

  for (const start of lots) {
    if (!remaining.delete(start)) continue;
    const cluster = [start];

    for (let i = 0; i < cluster.length; i++) {
      const a = cluster[i];

      for (const b of remaining) {
        if (
          Math.hypot(
            (a % level.width) - (b % level.width),
            Math.floor(a / level.width) - Math.floor(b / level.width),
          ) > 3.7
        )
          continue;

        cluster.push(b);
        remaining.delete(b);
      }
    }

    sim.villageGrowth.set(start, { next: DAY_SECONDS * (1 + (start % 9) / 40), added: 0 });
    cluster.forEach((id) => {
      const plot = level.villagePlots?.[id];
      const site: VillageSite = {
        home: id,
        village: start,
        cells: [id],
        phase: 'standing',
        due: 0,
      };

      if (plot?.wingTile !== undefined && level.tiles[plot.wingTile] === 'village')
        site.cells.push(plot.wingTile);

      for (const cell of site.cells) {
        sim.villageSites.set(cell, site);
        addTarget(sim, cell);
      }

      if (
        plot ? ['cottage', 'farmhouse', 'hall'].includes(plot.kind) : id % 5 !== 0 && id % 3 === 0
      )
        sim.residents.push(residentFor(level, id, start, sim.residents.length));
    });
  }
}

export function harmResident(sim: GameSimulation, r: Resident, damage: number) {
  if (r.hp <= 0) return;
  r.hp = Math.max(0, r.hp - damage);
  if (r.hp) return;
  r.firefighting = undefined;
  r.diedAt = sim.stats.elapsedTime;
  const village = sim.residents.filter((other) => other.village === r.village);
  const spacing = DAY_SECONDS / village.length;
  const lastReturn = village.reduce(
    (latest, other) => (other !== r && other.hp === 0 ? Math.max(latest, other.returnsAt) : latest),
    r.diedAt,
  );
  r.returnsAt = Math.min(r.diedAt + DAY_SECONDS, lastReturn + spacing);
}

export function breakVillageSite(sim: GameSimulation, site: VillageSite, burned = false) {
  if (site.phase === 'ruin') return;
  const victim = sim.residents.find((r) => r.home === site.home);
  const closest =
    victim ??
    sim.residents
      .filter((r) => r.village === site.village && r.hp > 0)
      .sort((a, b) => distanceToLot(sim, a, site.home) - distanceToLot(sim, b, site.home))[0];
  if (closest && !burned) harmResident(sim, closest, Infinity);
  site.burned = burned;
  site.phase = 'ruin';
  site.due = sim.stats.elapsedTime + 24 + (site.home % 29);

  for (const cell of site.cells) {
    sim.level.tiles[cell] = 'ground';
    sim.deadfalls.delete(cell);
    const target = sim.barrels.find((b) => b.terrainTile === cell);
    if (target) target.exploded = true;
  }

  sim.villageRevision++;
}

function distanceToLot(sim: GameSimulation, r: Resident, id: number) {
  const c = center(id, sim.level.width);
  return Math.hypot(r.x - c.x, r.y - c.y);
}

function freeLot(sim: GameSimulation, id: number) {
  const { width, tiles } = sim.level;
  const x = id % width;
  const y = Math.floor(id / width);
  if (tiles[id] !== 'ground' || sim.fire.patches.has(id) || !isTileWalkable(sim, x, y))
    return false;
  const c = center(id, width);

  return (
    !sim.level.buildings.some(
      (b) =>
        b.kind === 'fort' && x >= b.tileX && x < b.tileX + 3 && y >= b.tileY && y < b.tileY + 3,
    ) &&
    !sim.sectors.some((s) => s.flagX === c.x && s.flagY === c.y) &&
    !sim.barrels.some(
      (b) => !b.exploded && Math.floor(b.x / TILE_SIZE) === x && Math.floor(b.y / TILE_SIZE) === y,
    ) &&
    !sim.units.some(
      (u) =>
        u.hp > 0 &&
        Math.abs(c.x - u.x) < TILE_SIZE / 2 + UNIT_STATS[u.kind].radius &&
        Math.abs(c.y - u.y) < TILE_SIZE / 2 + UNIT_STATS[u.kind].radius,
    )
  );
}

function startWork(sim: GameSimulation, site: VillageSite) {
  site.phase = 'building';
  site.due = sim.stats.elapsedTime + villageBuildTime;
  for (const cell of site.cells) {
    sim.deadfalls.add(cell);
    addTarget(sim, cell);
  }
}

function expand(sim: GameSimulation, village: number) {
  const { width, height, tiles } = sim.level;
  const homes = sim.residents.filter((r) => r.village === village && r.hp > 0);

  for (const r of homes)
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const x = (r.home % width) + dx;
        const y = Math.floor(r.home / width) + dy;
        const id = y * width + x;
        if (
          x <= 0 ||
          y <= 0 ||
          x >= width - 1 ||
          y >= height - 1 ||
          sim.villageSites.has(id) ||
          sim.level.villageYards?.includes(id) ||
          !freeLot(sim, id)
        )
          continue;

        const neighbors = [id - 1, id + 1, id - width, id + width];
        if (
          !neighbors.some((n) => tiles[n] === 'road' || tiles[n] === 'lane') ||
          neighbors.filter((n) => isTileWalkable(sim, n % width, Math.floor(n / width))).length < 3
        )
          continue;

        const site: VillageSite = { home: id, village, cells: [id], phase: 'building', due: 0 };
        sim.villageSites.set(id, site);
        sim.level.villagePlots![id] = { kind: 'cottage', facing: streetFacing(sim.level, id) };
        startWork(sim, site);

        return true;
      }

  return false;
}

export function advanceVillageLife(sim: GameSimulation, dt: number) {
  const time = sim.stats.elapsedTime;

  for (const [cell, site] of sim.villageSites) {
    if (cell !== site.home || site.phase === 'standing' || time < site.due) continue;
    if (site.cells.some((id) => sim.fire.patches.has(id))) continue;
    if (site.phase === 'ruin') {
      if (site.cells.every((id) => freeLot(sim, id))) startWork(sim, site);
      else site.due = time + 8;
    } else {
      site.phase = 'standing';

      for (const id of site.cells) {
        sim.deadfalls.delete(id);
        sim.level.tiles[id] = 'village';
      }

      if (
        sim.level.villagePlots?.[cell]?.kind === 'cottage' &&
        !sim.residents.some((r) => r.home === cell)
      )
        sim.residents.push(residentFor(sim.level, cell, site.village, sim.residents.length));
      sim.villageRevision++;
    }
  }

  for (const r of sim.residents) {
    const normal = routine(r, sim.level.width, time);
    if (r.hp <= 0) {
      if (time < r.returnsAt || sim.villageSites.get(r.home)?.phase !== 'standing') continue;
      r.hp = residentHealth;
      Object.assign(r, normal);
    }
    if (!respondToFire(sim, r, dt, normal)) Object.assign(r, normal);
  }

  for (const [id, growth] of sim.villageGrowth) {
    if (time < growth.next || growth.added >= 2) continue;
    const settled = sim.residents.filter((r) => r.village === id);
    if (settled.length && settled.every((r) => r.hp > 0) && expand(sim, id)) {
      growth.added++;
      growth.next = time + DAY_SECONDS;
    } else growth.next = time + 45;
  }
}
