// Run factory queues, spawn recruits and handle building defenses.

import { recruitPrice, roster } from './economy';
import { incomeRates } from './citadel';
import { sound } from './audio';
import { fireWeapon, spawnExplosion } from './combat';
import { pushRadio } from './communications';
import { TILE_SIZE, UNIT_STATS } from './constants';
import { DIFFICULTIES } from './difficulty';
import { dist, isTileWalkable, NavigationGrid } from './navigation';
import type { BuildingEntity, GameSimulation, Team, UnitEntity, UnitKind } from './types';

export function getProductionSpeedMultiplier(sim: GameSimulation, team: Team): number {
  if (team === 'neutral') return 0;
  const count = sim.sectors.filter((s) => s.team === team).length;
  // One sector gives normal production speed. Each extra sector adds 28%.
  return Math.max(0.65, 0.72 + count * 0.28);
}

function spawnUnitFromFactory(sim: GameSimulation, b: BuildingEntity) {
  const kind = b.producing;
  const st = UNIT_STATS[kind];
  const exits: { x: number; y: number }[] = [];

  for (let y = b.tileY - 1; y <= b.tileY + b.h / TILE_SIZE; y++) {
    for (let x = b.tileX - 1; x <= b.tileX + b.w / TILE_SIZE; x++) {
      if (isTileWalkable(sim, x, y))
        exits.push({ x: (x + 0.5) * TILE_SIZE, y: (y + 0.5) * TILE_SIZE });
    }
  }

  const preferredX = b.x + (b.team === 'red' ? -b.w * 0.75 : b.w * 0.75);
  const preferredY = b.y;
  exits.sort(
    (a, b) => dist(a.x, a.y, preferredX, preferredY) - dist(b.x, b.y, preferredX, preferredY),
  );

  const exit = exits.find(
    ({ x, y }) =>
      !sim.units.some(
        (unit) =>
          unit.hp > 0 && dist(unit.x, unit.y, x, y) < st.radius + UNIT_STATS[unit.kind].radius,
      ),
  );

  if (!exit) return false;
  const { x: spawnX, y: spawnY } = exit;
  const path =
    b.team === 'red'
      ? []
      : new NavigationGrid(sim).findPath(exit, { x: b.rallyX, y: b.rallyY }, st.radius);

  const unit: UnitEntity = {
    id: `reinforcement_${sim.nextEntityId++}`,
    kind,
    team: b.team,
    x: spawnX,
    y: spawnY,
    vx: 0,
    vy: 0,
    angle: b.team === 'red' ? Math.PI : 0,
    turretAngle: b.team === 'red' ? Math.PI : 0,
    hp: st.hp,
    maxHp: st.hp,
    driverHp: st.driverHp,
    maxDriverHp: st.driverHp,
    targetX: path.length ? b.rallyX : null,
    targetY: path.length ? b.rallyY : null,
    path,
    targetEntityId: null,
    hijackTargetId: null,
    attackMove: true,
    cooldown: 0,
    idleTime: 0,
    idleActivity: 'none',
    recoil: 0,
    selected: false,
    bubbleText: null,
    bubbleTimer: 0,
  };

  sim.units.push(unit);

  if (b.team === 'blue') {
    sim.stats.blueUnitsBuilt++;
    sound.playUnitReady();
  } else if (b.team === 'red') {
    sim.stats.redUnitsBuilt++;
  }

  return true;
}

export function updateBuildings(sim: GameSimulation, dt: number) {
  const income = incomeRates(sim);
  sim.gold += dt * income.blue;
  sim.redGold += dt * income.red;
  const blueMult = getProductionSpeedMultiplier(sim, 'blue');
  const redMult =
    getProductionSpeedMultiplier(sim, 'red') * DIFFICULTIES[sim.level.aiDifficulty].production;

  for (const b of sim.buildings) {
    if (b.hp <= 0) continue;

    if (b.construction > 0) {
      b.construction = Math.max(0, b.construction - dt);
      continue;
    }

    if (roster[b.kind].length && b.team !== 'neutral' && b.queue.length) {
      b.producing = b.queue[0];
      const mult = b.team === 'blue' ? blueMult : redMult;
      const buildTime = UNIT_STATS[b.producing].buildTime;
      b.productionProgress = Math.min(1, b.productionProgress + (dt * mult) / buildTime);

      if (b.productionProgress >= 1 && spawnUnitFromFactory(sim, b)) {
        b.productionProgress = 0;
        b.queue.shift();
        if (b.queue.length) b.producing = b.queue[0];
      }
    }

    if (
      (b.kind === 'turret' || (b.kind === 'fort' && b.citadelTier === 3)) &&
      b.team !== 'neutral'
    ) {
      if (b.cooldown > 0) b.cooldown = Math.max(0, b.cooldown - dt);
      const range = b.kind === 'fort' ? 150 : 120;
      let nearest: UnitEntity | null = null;
      let bestD = range;

      for (const u of sim.units) {
        if (u.hp <= 0 || u.team === b.team || u.team === 'neutral') continue;
        const d = dist(b.x, b.y, u.x, u.y);
        if (d < bestD) {
          bestD = d;
          nearest = u;
        }
      }

      if (nearest) {
        b.turretAngle = Math.atan2(nearest.y - b.y, nearest.x - b.x);
        if (b.cooldown <= 0) {
          b.cooldown = b.kind === 'fort' ? 0.95 : 1.15;
          fireWeapon(sim, b.x, b.y, b.turretAngle, nearest.x, nearest.y, b.kind, b.team);
        }
      }
    }
  }

  for (const b of sim.buildings) {
    if (b.hp <= 0) {
      spawnExplosion(sim, b.x, b.y, 64, 45, 8, b.team === 'blue' ? 'red' : 'blue', { large: true });
      if (b.kind === 'fort') {
        sim.winner = b.team === 'red' ? 'blue' : 'red';
        sound.playCapture(sim.winner === 'blue');
        pushRadio(
          sim,
          'Marshal Iona',
          sim.winner === 'blue'
            ? 'Crimson Citadel shattered! Total victory!'
            : 'Our Citadel fell! Fall back!',
          sim.winner === 'blue' ? 'victory' : 'alert',
        );
      }
    }
  }

  sim.buildings = sim.buildings.filter((b) => b.hp > 0);
}

export function setFactoryProduction(sim: GameSimulation, buildingId: string, kind: UnitKind) {
  const b = sim.buildings.find((bld) => bld.id === buildingId && bld.team === 'blue');
  if (!b || b.construction || !roster[b.kind].includes(kind) || sim.gold < recruitPrice(kind))
    return;
  sim.gold -= recruitPrice(kind);
  b.queue.push(kind);
  b.producing = b.queue[0];
  sound.playOrder();
}

export function setFactoryRally(
  sim: GameSimulation,
  buildingId: string,
  worldX: number,
  worldY: number,
) {
  const b = sim.buildings.find((bld) => bld.id === buildingId && bld.team === 'blue');
  if (!b || !roster[b.kind].length) return false;
  if (!isTileWalkable(sim, Math.floor(worldX / TILE_SIZE), Math.floor(worldY / TILE_SIZE)))
    return false;
  b.rallyX = worldX;
  b.rallyY = worldY;
  sound.playOrder();

  return true;
}
