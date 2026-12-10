// Find a safe spot for a villager to fight a nearby fire.

import { cellAt, cellCenter, neighbors } from './fireState';
import { isTileWalkable } from './navigation';
import type { GameSimulation, Resident } from './types';

export interface FireResponse {
  target?: number;
  path: number[];
  nextThrow: number;
  lastThrow?: number;
}

function safe(sim: GameSimulation, cell: number) {
  return (
    cell >= 0 &&
    !sim.fire.patches.has(cell) &&
    isTileWalkable(sim, cell % sim.level.width, Math.floor(cell / sim.level.width))
  );
}

function findResponse(
  sim: GameSimulation,
  start: number,
  accept: (cell: number) => number | undefined,
  distance = 6,
): FireResponse | undefined {
  if (start < 0) return;
  const queue = [{ cell: start, path: [] as number[] }];
  const visited = new Set([start]);

  for (let i = 0; i < queue.length; i++) {
    const { cell, path } = queue[i];
    const target = safe(sim, cell) ? accept(cell) : undefined;
    if (target !== undefined)
      return { path, nextThrow: 0, target: target >= 0 ? target : undefined };
    if (path.length >= distance) continue;

    for (const next of neighbors(sim, cell)) {
      if (visited.has(next) || !safe(sim, next)) continue;
      visited.add(next);
      queue.push({ cell: next, path: [...path, next] });
    }
  }
}

function throwWater(sim: GameSimulation, resident: Resident, cell: number) {
  const fire = sim.fire.patches.get(cell);
  if (!fire) return;
  fire.heat -= fire.fuel === 'structure' ? 0.22 : 0.33;
  if (fire.heat <= 0.12) sim.fire.patches.delete(cell);
  const pos = cellCenter(sim, cell);

  for (let i = 0; i < 7; i++) {
    const life = 0.43 + 0.028 * i,
      drift = (i - 3) * 4;
    const dx = pos.x - resident.x,
      dy = pos.y - resident.y;

    sim.particles.push({
      x: resident.x,
      y: resident.y,
      vx: dx / life - (dy * drift) / 48,
      vy: dy / life + (dx * drift) / 48,
      radius: 1.8 + (i % 3) * 0.46,
      kind: 'water',
      color: '#a5d7e0',
      alpha: 0.86,
      life,
      maxLife: life,
    });
  }
}

export function respondToFire(
  sim: GameSimulation,
  r: Resident,
  dt: number,
  home: { x: number; y: number },
) {
  const { patches } = sim.fire;
  if (!patches.size && !r.firefighting) return false;
  const now = sim.stats.elapsedTime;
  const here = cellAt(sim, r.x, r.y);
  const homeCell = cellAt(sim, home.x, home.y);
  let response = r.firefighting;

  if (patches.has(here) && (!response?.path.length || response.target !== undefined)) {
    response = findResponse(sim, here, () => -1) ?? { path: [], nextThrow: 0 };
  } else if (
    response?.path.some((cell) => !safe(sim, cell)) ||
    (response?.target !== undefined && (!patches.has(response.target) || r.hp < 8))
  ) {
    response = { path: [], nextThrow: 0 };
  }

  const canHelp = r.variant % 4 !== 3 && r.hp >= 8 && !patches.has(here);
  if (
    (!response || (!response.path.length && response.target === undefined)) &&
    canHelp &&
    patches.size &&
    Math.floor(now + r.variant * 0.37) !== Math.floor(now - dt + r.variant * 0.37)
  ) {
    const nearby = new Set<number>();

    for (const cell of patches.keys()) {
      const site = sim.villageSites.get(cell);
      const pos = cellCenter(sim, cell);
      const nearHome = Math.hypot(pos.x - home.x, pos.y - home.y) < sim.tileSize * 2.4;
      if (site?.village === r.village || nearHome) nearby.add(cell);
    }

    if (nearby.size)
      response =
        findResponse(sim, here, (cell) => neighbors(sim, cell).find((n) => nearby.has(n))) ??
        response;
  }

  if (!response) return false;
  r.firefighting = response;

  if (!response.path.length && response.target === undefined && safe(sim, homeCell)) {
    if (here !== homeCell) {
      response.path =
        findResponse(sim, here, (cell) => (cell === homeCell ? -1 : undefined), 10)?.path ?? [];
    } else {
      const distance = Math.hypot(home.x - r.x, home.y - r.y);
      if (distance < 2) {
        r.firefighting = undefined;
        return false;
      }
      move(r, home.x, home.y, dt);

      return true;
    }
  }

  const next = response.path[0];
  if (next !== undefined) {
    const point = cellCenter(sim, next);
    if (move(r, point.x, point.y, dt)) response.path.shift();
  } else if (response.target !== undefined) {
    const station = cellCenter(sim, here);
    if (Math.hypot(r.x - station.x, r.y - station.y) > sim.tileSize * 0.22) {
      move(r, station.x, station.y, dt);
      return true;
    }
    const fire = cellCenter(sim, response.target);
    r.activity = 'douse';
    r.angle = Math.atan2(fire.x - r.x, fire.y - r.y);

    if (now >= response.nextThrow) {
      response.nextThrow = now + 2.65 + (r.variant % 4) * 0.19;
      response.lastThrow = now;
      throwWater(sim, r, response.target);
    }
  } else r.activity = 'rest';

  return true;
}

function move(r: Resident, x: number, y: number, dt: number) {
  const dx = x - r.x,
    dy = y - r.y;
  const distance = Math.hypot(dx, dy);
  const step = 35 * dt;
  const fraction = distance > step ? step / distance : 1;
  r.x += dx * fraction;
  r.y += dy * fraction;
  r.angle = Math.atan2(dx, dy);
  r.activity = 'walk';

  return fraction === 1;
}
