// Check construction sites and handle payments, upgrades and refunds.

import { orderBridge, bridgePrice, bridgePlacement, type BridgeSite } from './bridges';
import { BUILDING_STATS, TILE_SIZE, UNIT_STATS, VEHICLE_KINDS } from './constants';
import { isTileWalkable } from './navigation';
import { citadels, nextCitadelTier, type CitadelTier } from './citadel';
import type { BuildingKind, BuildingEntity, GameSimulation, UnitKind } from './types';

export const constructionPrices = {
  bridge: bridgePrice,
  robot_factory: 75,
  vehicle_factory: 120,
  mage_tower: 95,
  temple: 85,
  turret: 60,
};

export type BuildChoice = keyof typeof constructionPrices;
export const constructionTime = 16;
export interface StructurePlacement {
  tileX: number;
  tileY: number;
  wTiles: number;
  hTiles: number;
  bridge: BridgeSite | null;
  error: string;
}

export const roster: Record<BuildingKind, UnitKind[]> = {
  fort: [],
  turret: [],
  robot_factory: ['grunt', 'tough', 'sniper'],
  vehicle_factory: VEHICLE_KINDS,
  mage_tower: ['pyro', 'laser'],
  temple: ['priest'],
};

export const recruitPrice = (kind: UnitKind) => UNIT_STATS[kind].buildTime * 2;

export function fortify(sim: GameSimulation, b: BuildingEntity) {
  if (b.kind === 'fort' || b.team !== 'blue' || b.construction || b.upgraded || sim.gold < 65)
    return;
  sim.gold -= 65;
  b.upgraded = true;
  const bonus = Math.ceil(b.maxHp * 0.5);
  b.maxHp += bonus;
  b.hp += bonus;
}

export function upgradeCitadel(
  sim: GameSimulation,
  id: string,
  team: 'blue' | 'red' = 'blue',
  expectedTier?: CitadelTier,
) {
  const b = sim.buildings.find((building) => building.id === id && building.team === team);
  if (
    !b ||
    b.hp <= 0 ||
    b.construction ||
    (expectedTier !== undefined && (b.citadelTier ?? 1) !== expectedTier)
  )
    return 'Citadel unavailable.';

  const tier = nextCitadelTier(b);
  if (!tier) return 'Citadel is at its final tier.';
  const next = citadels[tier];
  const wallet = team === 'blue' ? 'gold' : 'redGold';
  if (sim[wallet] < next.cost) return 'More gold needed.';
  const x = b.tileX - (tier === 2 ? 1 : 0),
    y = b.tileY - (tier === 2 ? 1 : 0);

  for (let ty = y; ty < y + tier; ty++)
    for (let tx = x; tx < x + tier; tx++)
      if (!isTileWalkable(sim, tx, ty, b.id)) return 'Clear the citadel grounds to expand.';

  if (
    sim.units.some(
      (unit) =>
        unit.hp > 0 &&
        unit.x + UNIT_STATS[unit.kind].radius > x * TILE_SIZE &&
        unit.x - UNIT_STATS[unit.kind].radius < (x + tier) * TILE_SIZE &&
        unit.y + UNIT_STATS[unit.kind].radius > y * TILE_SIZE &&
        unit.y - UNIT_STATS[unit.kind].radius < (y + tier) * TILE_SIZE,
    )
  )
    return 'Move troops away from the citadel grounds.';

  sim[wallet] -= next.cost;
  b.hp += next.hp - b.maxHp;
  b.maxHp = next.hp;
  b.citadelTier = tier;
  b.tileX = x;
  b.tileY = y;
  b.w = b.h = tier * TILE_SIZE;
  b.x = (x + tier / 2) * TILE_SIZE;
  b.y = (y + tier / 2) * TILE_SIZE;

  return '';
}

function buildingPlacementError(
  sim: GameSimulation,
  kind: Exclude<BuildChoice, 'bridge'>,
  tx: number,
  ty: number,
) {
  if (sim.gold < constructionPrices[kind]) return 'More gold needed.';
  const { wTiles, hTiles } = BUILDING_STATS[kind];
  const inside = (x: number, y: number) => x >= tx && x < tx + wTiles && y >= ty && y < ty + hTiles;
  if (
    sim.level.buildings.some(
      (b) =>
        b.kind === 'fort' &&
        tx < b.tileX + 3 &&
        tx + wTiles > b.tileX &&
        ty < b.tileY + 3 &&
        ty + hTiles > b.tileY,
    )
  )
    return 'Leave room for the citadel to expand.';

  for (let y = ty; y < ty + hTiles; y++)
    for (let x = tx; x < tx + wTiles; x++) {
      if (!isTileWalkable(sim, x, y) || sim.level.tiles[y * sim.level.width + x] === 'bridge')
        return 'Choose a clear patch of land.';
    }

  if (
    sim.units.some((u) => inside(u.x / TILE_SIZE, u.y / TILE_SIZE)) ||
    sim.sectors.some((s) => inside(s.flagX / TILE_SIZE, s.flagY / TILE_SIZE)) ||
    sim.barrels.some((b) => !b.exploded && inside(b.x / TILE_SIZE, b.y / TILE_SIZE))
  )
    return 'This site is occupied.';

  return '';
}

export function inspectPlacement(
  sim: GameSimulation,
  kind: BuildChoice,
  wx: number,
  wy: number,
): StructurePlacement {
  const tileX = Math.floor(wx / TILE_SIZE);
  const tileY = Math.floor(wy / TILE_SIZE);
  if (kind === 'bridge') {
    const { span, error } = bridgePlacement(sim, tileX, tileY);
    if (!span) return { tileX, tileY, wTiles: 1, hTiles: 1, bridge: null, error };
    const first = span.cells[0];
    return {
      tileX: first % sim.level.width,
      tileY: Math.floor(first / sim.level.width),
      wTiles: span.horizontal ? span.cells.length : 1,
      hTiles: span.horizontal ? 1 : span.cells.length,
      bridge: span,
      error,
    };
  }

  const { wTiles, hTiles } = BUILDING_STATS[kind];
  return {
    tileX,
    tileY,
    wTiles,
    hTiles,
    bridge: null,
    error: buildingPlacementError(sim, kind, tileX, tileY),
  };
}

export function placeStructure(sim: GameSimulation, kind: BuildChoice, wx: number, wy: number) {
  if (kind === 'bridge') return orderBridge(sim, wx, wy);
  const { tileX: tx, tileY: ty, wTiles, hTiles, error } = inspectPlacement(sim, kind, wx, wy);
  if (error) return error;
  const { hp } = BUILDING_STATS[kind];
  const x = (tx + wTiles / 2) * TILE_SIZE,
    y = (ty + hTiles / 2) * TILE_SIZE;
  sim.gold -= constructionPrices[kind];

  sim.buildings.push({
    id: 'site_' + sim.nextEntityId++,
    kind,
    tileX: tx,
    tileY: ty,
    x,
    y,
    w: wTiles * TILE_SIZE,
    h: hTiles * TILE_SIZE,
    team: 'blue',
    sectorId: sim.level.sectorMap[ty * sim.level.width + tx],
    hp,
    maxHp: hp,
    construction: constructionTime,
    queue: [],
    producing: roster[kind][0] ?? 'grunt',
    productionProgress: 0,
    rallyX: x,
    rallyY: y + (hTiles / 2 + 1) * TILE_SIZE,
    cooldown: 0,
    turretAngle: 0,
  });

  return '';
}

export function cancelStructure(sim: GameSimulation, id: string) {
  const index = sim.buildings.findIndex((building) => building.id === id);
  const building = sim.buildings[index];
  if (
    !building ||
    building.kind === 'fort' ||
    building.team !== 'blue' ||
    building.hp <= 0 ||
    building.construction <= 0
  )
    return false;

  sim.buildings.splice(index, 1);
  sim.gold += constructionPrices[building.kind];
  return true;
}
