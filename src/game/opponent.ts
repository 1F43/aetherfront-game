// Choose what the opposing army builds and where its squads go next.

import { DIFFICULTIES } from './difficulty';
import { recruitPrice, roster, upgradeCitadel } from './economy';
import { citadels, nextCitadelTier } from './citadel';
import { canDamageBuildings } from './combat';
import { HIJACK_RANGE, TILE_SIZE, UNIT_STATS } from './constants';
import { NavigationGrid } from './navigation';
import { CAPTURE_RADIUS } from './objectives';
import type { GameSimulation, UnitEntity } from './types';

export function updateAi(sim: GameSimulation, dt: number) {
  const rules = DIFFICULTIES[sim.level.aiDifficulty];
  sim.aiTimer -= dt;
  sim.aiWaveTimer -= dt;
  if (sim.aiTimer > 0) return;
  sim.aiTimer = rules.interval;

  const army = sim.units.filter((unit) => unit.team === 'red' && unit.hp > 0);
  const objectives = sim.sectors.filter(
    (sector) => sector.team === 'neutral' || (rules.seizeOwned && sector.team === 'blue'),
  );

  const capturing = new Set(
    army.filter((unit) =>
      objectives.some(
        (sector) => Math.hypot(unit.x - sector.flagX, unit.y - sector.flagY) <= CAPTURE_RADIUS,
      ),
    ),
  );

  const idle = army.filter(
    (unit) =>
      !capturing.has(unit) && !unit.path.length && !unit.targetEntityId && !unit.hijackTargetId,
  );
  const citadel = sim.buildings.find((b) => b.team === 'red' && b.kind === 'fort' && b.hp > 0);
  const next = citadel && nextCitadelTier(citadel);
  const developing = next && army.length >= 3 && sim.stats.elapsedTime >= (next === 2 ? 45 : 130);
  if (citadel && developing && next && sim.redGold >= citadels[next].cost)
    upgradeCitadel(sim, citadel.id, 'red', citadel.citadelTier);

  const reserve = developing && next && citadel?.citadelTier !== next ? citadels[next].cost : 0;
  const navigation = new NavigationGrid(sim);

  // Check every queue before giving the first siege engine priority.
  let needsSiege =
    !army.some((unit) => canDamageBuildings(unit.kind)) &&
    !sim.buildings.some(
      (building) =>
        building.team === 'red' && building.hp > 0 && building.queue.some(canDamageBuildings),
    );

  for (const building of sim.buildings) {
    if (
      building.team !== 'red' ||
      building.hp <= 0 ||
      building.construction ||
      building.queue.length
    )
      continue;

    const choices = roster[building.kind];
    if (!choices.length) continue;
    const siege = needsSiege ? choices.find(canDamageBuildings) : undefined;
    const kind =
      siege ?? (rules.adapt ? choices[Math.floor(Math.random() * choices.length)] : choices[0]);
    const price = recruitPrice(kind);

    if (sim.redGold - reserve >= price) {
      sim.redGold -= price;
      building.queue.push(kind);
      if (canDamageBuildings(kind)) needsSiege = false;
    }
  }

  if (rules.hijack) {
    const reserved = new Set(army.map((unit) => unit.hijackTargetId));
    const wrecks = sim.units.filter(
      (v) => v.team === 'neutral' && UNIT_STATS[v.kind].isVehicle && !reserved.has(v.id),
    );

    for (const vehicle of wrecks) {
      const crew = idle.find(
        (unit) =>
          !unit.hijackTargetId &&
          !UNIT_STATS[unit.kind].isVehicle &&
          Math.hypot(unit.x - vehicle.x, unit.y - vehicle.y) < 300,
      );

      if (!crew) continue;
      const path = navigation.findPath(crew, vehicle, UNIT_STATS[crew.kind].radius, {
        range: HIJACK_RANGE,
      });
      if (!path.length) continue;
      crew.path = path;
      crew.hijackTargetId = vehicle.id;
      crew.attackMove = false;
    }
  }

  const occupied = new Set(
    army
      .filter((unit) => unit.targetX !== null && unit.path.length)
      .map((unit) => `${unit.targetX},${unit.targetY}`),
  );
  let scoutsSent = 0;

  for (const unit of idle) {
    if (scoutsSent >= rules.scouts) break;
    if (unit.hijackTargetId) continue;
    const nearest = objectives
      .filter((sector) => !occupied.has(`${sector.flagX},${sector.flagY}`))
      .sort(
        (a, b) =>
          Math.hypot(unit.x - a.flagX, unit.y - a.flagY) -
          Math.hypot(unit.x - b.flagX, unit.y - b.flagY),
      );

    for (const sector of nearest) {
      const path = navigation.findPath(
        unit,
        { x: sector.flagX, y: sector.flagY },
        UNIT_STATS[unit.kind].radius,
        { range: CAPTURE_RADIUS - 6 },
      );

      if (!path.length) continue;
      unit.targetX = sector.flagX;
      unit.targetY = sector.flagY;
      unit.attackMove = true;
      unit.path = path;
      occupied.add(`${sector.flagX},${sector.flagY}`);
      scoutsSent++;
      break;
    }
  }

  if (sim.aiWaveTimer > 0) return;
  const fort = sim.buildings.find((b) => b.kind === 'fort' && b.team === 'blue' && b.hp > 0);
  if (!fort || army.length < rules.force) return;
  sim.aiWaveTimer = rules.waveInterval;

  const raiders: UnitEntity[] = army
    .filter((unit) => !capturing.has(unit) && !unit.targetEntityId && !unit.hijackTargetId)
    .sort(
      (a, b) =>
        Number(canDamageBuildings(b.kind)) - Number(canDamageBuildings(a.kind)) ||
        Math.hypot(a.x - fort.x, a.y - fort.y) - Math.hypot(b.x - fort.x, b.y - fort.y),
    );

  for (const unit of raiders.slice(0, Math.floor(army.length * rules.raidShare))) {
    const siege = canDamageBuildings(unit.kind);
    const { range, radius } = UNIT_STATS[unit.kind];
    const path = navigation.findPath(unit, fort, radius, {
      range: siege ? range : Math.max(range, TILE_SIZE),
    });
    const end = path.at(-1);
    if (!end) continue;
    unit.targetEntityId = siege ? fort.id : null;
    unit.targetX = siege ? null : end.x;
    unit.targetY = siege ? null : end.y;
    unit.attackMove = true;
    unit.path = path;
  }
}
