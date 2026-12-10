// Spread fires across the map and let burned ground recover.

import { damageUnit } from './combat';
import { BUILDING_DAMAGE_MULTIPLIER, UNIT_STATS, WORLD_UNITS_PER_TILE } from './constants';
import {
  buildingAt,
  cellAt,
  cellCenter,
  fireRoll,
  fuelAt,
  ignite,
  neighbors,
  type FirePatch,
} from './fireState';
import { regionFor } from './generateRealm';
import { isTileWalkable } from './navigation';
import type { BuildingEntity, GameSimulation } from './types';
import { breakVillageSite, harmResident } from './villageLife';

const tick = 0.25;

function rainAtCell(sim: GameSimulation, cell: number) {
  const { x, y } = cellCenter(sim, cell);
  const scale = WORLD_UNITS_PER_TILE / sim.tileSize;
  return sim.weather.localRain(x * scale, y * scale);
}

function spread(sim: GameSimulation, fire: FirePatch) {
  fire.spreadsAt = Infinity;
  if (fire.depth >= 5) return;
  const { width } = sim.level;
  const angle = sim.weather.windAngle;
  const region = regionFor(sim.level);
  const dry = region === 'desert' || region === 'lava' ? 1.14 : region === 'winter' ? 0.64 : 1;

  for (const cell of neighbors(sim, fire.cell)) {
    const fuel = fuelAt(sim, cell);
    if (!fuel) continue;
    const downwind =
      ((cell % width) - (fire.cell % width)) * Math.cos(angle) +
      (Math.floor(cell / width) - Math.floor(fire.cell / width)) * Math.sin(angle);
    const catchChance = fuel === 'grass' ? 0.45 : 0.88;
    const momentum = fire.fuel === 'grass' ? 0.77 : 1;
    const dryness = Math.max(
      0.07,
      1 - 0.66 * rainAtCell(sim, cell) - 0.42 * sim.events.wetGround[cell],
    );

    if (
      fireRoll(cell, fire.cell) <
      catchChance *
        dry *
        momentum *
        (1 + (0.27 + 0.23 * sim.weather.gust) * downwind) *
        dryness *
        fire.heat
    )
      ignite(sim, cell, fire.team, fire.depth + 1);
  }
}

function rememberScorch(sim: GameSimulation, fire: FirePatch) {
  const { scars } = sim.fire;
  if (scars.has(fire.cell)) return;
  scars.set(fire.cell, { fadesAt: fire.startedAt + (fire.fuel === 'grass' ? 98 : 156) });
  sim.fire.scarRevision++;
}

function fellTree(sim: GameSimulation, cell: number) {
  if (sim.level.tiles[cell] !== 'forest' && !sim.fire.trees.get(cell)?.sprouted) return;
  sim.level.tiles[cell] = 'ground';
  const now = sim.stats.elapsedTime;
  const growsAt = now + 98 + 48 * fireRoll(cell, 3);
  sim.fire.trees.set(cell, { growsAt, maturesAt: growsAt + 62, sprouted: false });
  sim.fire.treeRevision++;
  for (const target of sim.barrels) if (target.terrainTile === cell) target.exploded = true;
}

function recover(sim: GameSimulation, now: number) {
  for (const [cell, scar] of sim.fire.scars) {
    if (now < scar.fadesAt || sim.fire.patches.has(cell)) continue;
    sim.fire.scars.delete(cell);
    sim.fire.scarRevision++;
  }

  for (const [cell, tree] of sim.fire.trees) {
    if (now < (tree.sprouted ? tree.maturesAt : tree.growsAt) || sim.fire.patches.has(cell))
      continue;
    const { width, tiles } = sim.level;
    const x = cell % width,
      y = Math.floor(cell / width);

    if (tiles[cell] !== 'ground' || sim.villageSites.has(cell) || buildingAt(sim, cell)) {
      tree.growsAt = now + 36;
      if (tree.sprouted) {
        tree.sprouted = false;
        sim.fire.treeRevision++;
      }
      continue;
    }

    if (!isTileWalkable(sim, x, y)) continue;
    const center = cellCenter(sim, cell);
    if (
      sim.units.some(
        (u) =>
          u.hp > 0 &&
          Math.max(Math.abs(center.x - u.x), Math.abs(center.y - u.y)) <
            sim.tileSize / 2 + UNIT_STATS[u.kind].radius,
      ) ||
      sim.residents.some((r) => r.hp > 0 && cellAt(sim, r.x, r.y) === cell)
    )
      continue;

    if (tree.sprouted) {
      tiles[cell] = 'forest';
      sim.fire.trees.delete(cell);
    } else {
      tree.sprouted = true;
      tree.maturesAt = now + 62;
    }

    sim.fire.treeRevision++;
  }
}

export function advanceFire(sim: GameSimulation) {
  const now = sim.stats.elapsedTime;
  if (now < sim.fire.nextTick) return;
  sim.fire.nextTick += tick;
  if (sim.fire.nextTick <= now) sim.fire.nextTick = now + tick;
  recover(sim, now);
  const { patches } = sim.fire;
  if (!patches.size) return;

  // Use the hottest tile under each building so big footprints don't multiply the damage.
  const burningBuildings = new Map<BuildingEntity, number>();
  const spreading: FirePatch[] = [];

  for (const fire of patches.values()) {
    const age = now - fire.startedAt;
    const rain = rainAtCell(sim, fire.cell);
    const rainLoss =
      rain * (fire.fuel === 'grass' ? 0.22 : fire.fuel === 'woodland' ? 0.105 : 0.075);
    fire.heat = Math.max(0, fire.heat - tick * rainLoss);

    if (now >= fire.endsAt || fire.heat <= 0.12) {
      patches.delete(fire.cell);
      continue;
    }
    fire.exposure += tick * fire.heat * Math.min(1, age / 2);
    if (fire.exposure > 1.15) rememberScorch(sim, fire);
    if (fire.fuel === 'woodland' && fire.exposure >= 12) fellTree(sim, fire.cell);

    const site = sim.villageSites.get(fire.cell);
    if (site && site.phase !== 'ruin') {
      const target = sim.barrels.find((b) => b.terrainTile === fire.cell && !b.exploded);
      if (target) {
        target.hp -= 6.5 * tick * fire.heat * BUILDING_DAMAGE_MULTIPLIER;
        if (target.hp <= 0) breakVillageSite(sim, site, true);
      }
    }

    const building = buildingAt(sim, fire.cell);
    if (building)
      burningBuildings.set(building, Math.max(burningBuildings.get(building) ?? 0, fire.heat));
    if (now >= fire.spreadsAt) spreading.push(fire);
  }

  for (const [building, heat] of burningBuildings)
    building.hp -= building.maxHp * 0.036 * tick * heat * BUILDING_DAMAGE_MULTIPLIER;

  for (const unit of sim.units) {
    const fire = patches.get(cellAt(sim, unit.x, unit.y));
    if (fire && unit.hp > 0) damageUnit(sim, unit, 12 * fire.heat * tick, 0, fire.team);
  }

  for (const resident of sim.residents) {
    const fire = patches.get(cellAt(sim, resident.x, resident.y));
    if (fire) harmResident(sim, resident, 7 * fire.heat * tick);
  }

  for (const barrel of sim.barrels) {
    if (barrel.exploded || barrel.terrainTile !== undefined) continue;
    const fire = patches.get(cellAt(sim, barrel.x, barrel.y));
    if (fire) barrel.hp -= 11 * fire.heat * tick;
  }

  // Wait until the end of the tick so a new fire can't spread again immediately.
  for (const fire of spreading) spread(sim, fire);
}
