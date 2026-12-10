// Track fuel, ignition and damage by tile.

import type { GameSimulation, Team } from './types';

export type Fuel = 'grass' | 'woodland' | 'structure';
export interface FirePatch {
  cell: number;
  fuel: Fuel;
  team: Team;
  startedAt: number;
  endsAt: number;
  spreadsAt: number;
  depth: number;
  heat: number;
  exposure: number;
}

export interface FireState {
  patches: Map<number, FirePatch>;
  scars: Map<number, { fadesAt: number }>;
  trees: Map<number, { growsAt: number; maturesAt: number; sprouted: boolean }>;
  nextTick: number;
  scarRevision: number;
  treeRevision: number;
}

export function createFireState(): FireState {
  return {
    patches: new Map(),
    scars: new Map(),
    trees: new Map(),
    nextTick: 0,
    scarRevision: 0,
    treeRevision: 0,
  };
}

export function cellAt(sim: GameSimulation, x: number, y: number) {
  const col = Math.floor(x / sim.tileSize);
  const row = Math.floor(y / sim.tileSize);
  return col >= 0 && col < sim.level.width && row >= 0 && row < sim.level.height
    ? row * sim.level.width + col
    : -1;
}

export function cellCenter(sim: GameSimulation, cell: number) {
  return {
    x: ((cell % sim.level.width) + 0.5) * sim.tileSize,
    y: (Math.floor(cell / sim.level.width) + 0.5) * sim.tileSize,
  };
}

export function neighbors(sim: GameSimulation, cell: number) {
  const { width, height } = sim.level;
  const x = cell % width,
    y = Math.floor(cell / width);
  const result: number[] = [];
  if (x > 0) result.push(cell - 1);
  if (x < width - 1) result.push(cell + 1);
  if (y > 0) result.push(cell - width);
  if (y < height - 1) result.push(cell + width);

  return result;
}

export function fireRoll(cell: number, salt: number) {
  let n = Math.imul(cell + 11, 1597334677) ^ Math.imul(salt + 97, 747796405);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function buildingAt(sim: GameSimulation, cell: number) {
  const col = cell % sim.level.width;
  const row = Math.floor(cell / sim.level.width);
  return sim.buildings.find(
    (b) =>
      b.hp > 0 &&
      col >= b.tileX &&
      row >= b.tileY &&
      col < b.tileX + b.w / sim.tileSize &&
      row < b.tileY + b.h / sim.tileSize,
  );
}

export function fuelAt(sim: GameSimulation, cell: number): Fuel | undefined {
  const tile = sim.level.tiles[cell];
  if (tile === 'forest' || sim.fire.trees.get(cell)?.sprouted) return 'woodland';
  if (
    (tile === 'village' &&
      sim.level.villagePlots?.[sim.villageSites.get(cell)?.home ?? cell]?.kind !== 'landmark') ||
    sim.villageSites.get(cell)?.phase === 'building' ||
    buildingAt(sim, cell)
  )
    return 'structure';

  if (tile === 'ground') return 'grass';
}

export function ignite(sim: GameSimulation, cell: number, team: Team, depth = 0) {
  if (cell < 0 || sim.fire.patches.has(cell)) return false;
  const fuel = fuelAt(sim, cell);
  if (!fuel || (sim.fire.scars.has(cell) && (depth > 0 || fuel === 'grass'))) return false;
  const now = sim.stats.elapsedTime;
  const duration = fuel === 'structure' ? 43 : fuel === 'woodland' ? 29 : 13;

  sim.fire.patches.set(cell, {
    cell,
    team,
    fuel,
    depth,
    startedAt: now,
    endsAt: now + duration,
    heat: 1,
    exposure: 0,
    spreadsAt: now + (fuel === 'grass' ? 5 : 8) + 2 * fireRoll(cell, depth),
  });

  return true;
}

export function igniteImpact(
  sim: GameSimulation,
  x: number,
  y: number,
  team: Team,
  splash = false,
) {
  const cell = cellAt(sim, x, y);
  if (cell < 0) return;
  ignite(sim, cell, team);
  if (!splash) return;
  for (const nearby of neighbors(sim, cell)) {
    const center = cellCenter(sim, nearby);
    if (Math.hypot(x - center.x, y - center.y) <= sim.tileSize * 0.77) ignite(sim, nearby, team);
  }
}
