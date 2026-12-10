// Track flooding, lightning strikes and earthquakes during a battle.

import { damageUnit } from './combat';
import { pushRadio } from './communications';
import { WORLD_UNITS_PER_TILE as U } from './constants';
import { buildingAt, cellAt, cellCenter, fuelAt, ignite, neighbors } from './fireState';
import { regionFor } from './generateRealm';
import type { GameSimulation, LevelData } from './types';
import { harmResident } from './villageLife';

export function createBattleEvents(level: LevelData) {
  return {
    wetGround: new Float32Array(level.tiles.length),
    flood: new Set<number>(),
    floodAt: -Infinity,
    lastStrike: -1,
    quakeStarted: false,
    groundRevision: 0,
    nextGroundTick: 0,
  };
}

export function floodDepth(sim: GameSimulation) {
  const age = sim.stats.elapsedTime - sim.events.floodAt;
  return Math.max(0, Math.min(1, age / 6, (48 - age) / 23));
}

function floodBanks(sim: GameSimulation, strike: NonNullable<GameSimulation['weather']['strike']>) {
  const { tiles, elevations, width } = sim.level;

  const canFlood = (cell: number) =>
    (tiles[cell] === 'ground' || tiles[cell] === 'lane' || tiles[cell] === 'road') &&
    !sim.villageSites.has(cell) &&
    !buildingAt(sim, cell);

  let start = -1,
    best = Infinity;

  for (let cell = 0; cell < tiles.length; cell++) {
    if (sim.events.wetGround[cell] < 0.29 || !canFlood(cell)) continue;
    if (!neighbors(sim, cell).some((next) => tiles[next] === 'water')) continue;
    const x = ((cell % width) + 0.5) * U;
    const z = (Math.floor(cell / width) + 0.5) * U;
    if (sim.weather.localRain(x, z) < 0.53) continue;
    const score = Math.hypot(x - strike.x, z - strike.z) + 60 * (elevations?.[cell] ?? 0);

    if (score < best) {
      start = cell;
      best = score;
    }
  }

  if (start < 0) return;
  const patch = new Set([start]);
  const highWater = (elevations?.[start] ?? 0) + 0.055;
  const limit = 7 + Math.floor(10 * sim.weather.roll(3000 + strike.id));

  for (const cell of patch) {
    for (const next of neighbors(sim, cell)) {
      if (patch.size >= limit) break;
      if (!patch.has(next) && (elevations?.[next] ?? 0) <= highWater && canFlood(next))
        patch.add(next);
    }
  }

  if (patch.size < 3) return;
  sim.events.flood = patch;
  sim.events.floodAt = sim.stats.elapsedTime;
  sim.events.groundRevision++;

  pushRadio(
    sim,
    'Scout',
    'The river has spilled over its banks. Shallow floodwater is slowing movement.',
    'alert',
  );
}

function handleStrike(
  sim: GameSimulation,
  strike: NonNullable<GameSimulation['weather']['strike']>,
) {
  const worldScale = U / sim.tileSize;
  const x = strike.x / worldScale,
    y = strike.z / worldScale;
  const cell = cellAt(sim, x, y);
  if (cell < 0) return;
  const rain = sim.weather.localRain(strike.x, strike.z);
  const region = regionFor(sim.level);
  const hazard = sim.weather.roll(5000 + strike.id * 3);

  if (
    hazard < 0.045 &&
    region !== 'lava' &&
    region !== 'winter' &&
    sim.stats.elapsedTime - sim.events.floodAt > 110
  ) {
    floodBanks(sim, strike);
  }

  if (hazard > 0.93 && rain < 0.86 && fuelAt(sim, cell) && ignite(sim, cell, 'neutral')) {
    pushRadio(sim, 'Scout', 'Lightning started a fire.', 'alert');
  }
  if (hazard < 0.85 || hazard > 0.93) return;
  const reach = sim.tileSize * 0.86;
  let injured = false;

  for (const unit of sim.units) {
    if (unit.hp <= 0 || Math.hypot(unit.x - x, unit.y - y) > reach) continue;
    damageUnit(sim, unit, unit.maxHp * 0.24, 0, 'neutral');
    injured = true;
  }

  for (const resident of sim.residents) {
    if (resident.hp <= 0 || Math.hypot(resident.x - x, resident.y - y) > reach) continue;
    harmResident(sim, resident, 17);
    injured = true;
  }

  if (injured)
    pushRadio(
      sim,
      'Scout',
      'A nearby lightning strike injured people caught in the open.',
      'alert',
    );
}

export function advanceBattleEvents(sim: GameSimulation) {
  const now = sim.stats.elapsedTime;
  const { weather, events } = sim;
  weather.update(now);
  const strike = weather.strike;

  if (strike && strike.id !== events.lastStrike && now - strike.time < 0.15) {
    events.lastStrike = strike.id;
    handleStrike(sim, strike);
  }

  if (!events.quakeStarted && now >= weather.quakeAt) {
    events.quakeStarted = true;
    pushRadio(sim, 'Scout', 'The ground is shaking!', 'alert');
    const nearby = new Set(
      sim.units
        .filter((unit) => unit.hp > 0)
        .slice(0, 20)
        .map((unit) => cellAt(sim, unit.x, unit.y)),
    );

    for (const cell of nearby) {
      if (cell < 0) continue;
      const { x, y } = cellCenter(sim, cell);
      sim.particles.push({
        x,
        y,
        vx: 4,
        vy: -2,
        kind: 'smoke',
        radius: 10,
        radiusGrowth: 11,
        color: '#aa977f',
        alpha: 0.32,
        life: 1.7,
        maxLife: 1.7,
      });
    }
  }

  if (now < events.nextGroundTick) return;
  events.nextGroundTick = now + 0.4;
  let changed = events.flood.size > 0 && now - events.floodAt >= 48;
  if (changed) events.flood.clear();
  const { width } = sim.level;

  for (let cell = 0; cell < events.wetGround.length; cell++) {
    const rain = weather.localRain(
      ((cell % width) + 0.5) * U,
      (Math.floor(cell / width) + 0.5) * U,
    );
    const wet = events.wetGround[cell];
    const next = wet + (rain - wet) * (rain > wet ? 0.067 : 0.016);
    events.wetGround[cell] = next;
    if (Math.round(next * 255) !== Math.round(wet * 255)) changed = true;
  }

  if (changed) events.groundRevision++;
}
