// Assign destinations and targets to the units in a selection.

import { sound } from './audio';
import { HIJACK_RANGE, ORDER_COLORS, orderMarkerScale, RADIO_LINES, UNIT_STATS } from './constants';
import { attackRange, canDamageBuildings, isBuildingTarget } from './combat';
import { squadLine } from './communications';
import { dist, distanceToGoal, NavigationGrid } from './navigation';
import { CAPTURE_RADIUS } from './objectives';
import type { GameSimulation } from './types';

export function orderUnitsMove(
  sim: GameSimulation,
  unitIds: string[],
  worldX: number,
  worldY: number,
  attackMove = false,
  capture = false,
) {
  const selected = sim.units.filter((u) => unitIds.includes(u.id) && u.team === 'blue' && u.hp > 0);
  const count = selected.length;
  if (count === 0) return false;
  const cols = Math.ceil(Math.sqrt(count));
  selected.sort((a, b) => a.y - b.y);
  const formation = Array.from({ length: Math.ceil(count / cols) }, (_, row) =>
    selected.slice(row * cols, (row + 1) * cols).sort((a, b) => a.x - b.x),
  ).flat();
  const spacing = Math.max(...selected.map((u) => UNIT_STATS[u.kind].radius)) * 2 + 4;
  const navigation = new NavigationGrid(sim);
  const destinations: Array<{ x: number; y: number; radius: number }> = [];

  let spoke = false;
  formation.forEach((u, idx) => {
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const rowSize = Math.min(cols, count - row * cols);
    const offsetX = (col - (rowSize - 1) / 2) * spacing;
    const offsetY = (row - Math.floor((count - 1) / cols) / 2) * spacing;
    const radius = UNIT_STATS[u.kind].radius;
    const goal = { x: worldX + offsetX, y: worldY + offsetY };
    let path = navigation.findPath(u, goal, radius, { avoid: destinations });
    let end = path.at(-1);

    if (capture && (!end || dist(end.x, end.y, worldX, worldY) > CAPTURE_RADIUS)) {
      path = navigation.findPath(u, { x: worldX, y: worldY }, radius, {
        range: CAPTURE_RADIUS - 1,
      });
      end = path.at(-1);
    }

    if (!end) return;
    destinations.push({ ...end, radius });

    u.targetX = end.x;
    u.targetY = end.y;
    u.targetEntityId = null;
    u.hijackTargetId = null;
    u.attackMove = attackMove;
    u.holdPosition = false;
    u.idleTime = 0;
    u.idleActivity = 'none';
    u.path = path;

    if (!spoke) {
      spoke = true;
      squadLine(
        sim,
        u,
        capture
          ? RADIO_LINES.capture
          : UNIT_STATS[u.kind].isVehicle
            ? RADIO_LINES.drive
            : RADIO_LINES.move,
      );
    }
  });

  if (!spoke) return false;
  const markerScale = Math.max(...selected.map((u) => orderMarkerScale(u.kind)));
  sim.particles.push({
    x: worldX,
    y: worldY,
    vx: 0,
    vy: 0,
    radius: 6 * markerScale,
    radiusGrowth: 16 * markerScale,
    color: attackMove ? ORDER_COLORS.attack : ORDER_COLORS.move,
    alpha: 0.75,
    life: 0.35,
    maxLife: 0.35,
    kind: 'ring',
  });

  sound.playOrder();
  return true;
}

export function orderUnitsAttack(
  sim: GameSimulation,
  unitIds: string[],
  targetId: string,
  allowFriendlyBuilding = false,
) {
  const target =
    sim.units.find((u) => u.id === targetId && u.team === 'red' && u.hp > 0) ??
    sim.buildings.find(
      (b) =>
        b.id === targetId &&
        b.hp > 0 &&
        (b.team === 'red' || (allowFriendlyBuilding && b.team === 'blue')),
    ) ??
    sim.barrels.find((b) => b.id === targetId && !b.exploded) ??
    sim.residents.find((r) => r.id === targetId && r.hp > 0);

  if (!target) return false;
  const building = isBuildingTarget(sim, target);
  const navigation = new NavigationGrid(sim);
  let spoke = false;

  for (const id of unitIds) {
    const u = sim.units.find((unit) => unit.id === id);
    if (!u || u.team !== 'blue' || u.hp <= 0 || (building && !canDamageBuildings(u.kind))) continue;
    const { radius } = UNIT_STATS[u.kind];
    const range = attackRange(u.kind, target);
    const inRange = distanceToGoal(u, target) <= range;
    const approach = inRange ? [] : navigation.findPath(u, target, radius, { range });
    if (!inRange && !approach.length) continue;
    u.targetEntityId = targetId;
    u.holdPosition = false;
    u.attackFriendlyBuilding = 'w' in target && target.team === 'blue';
    u.lastChaseAt = sim.stats.elapsedTime;
    u.targetX = null;
    u.targetY = null;
    u.path = approach;
    u.hijackTargetId = null;
    u.attackMove = false;
    u.idleTime = 0;
    u.idleActivity = 'none';

    if (!spoke) {
      spoke = true;
      squadLine(sim, u, RADIO_LINES.attack);
    }
  }

  if (spoke) sound.playOrder();
  return spoke;
}

export function orderUnitsHijack(sim: GameSimulation, unitIds: string[], vehicleId: string) {
  const vehicle = sim.units.find((v) => v.id === vehicleId && v.team === 'neutral');
  if (!vehicle) return;

  const infantry = sim.units.filter(
    (u) => unitIds.includes(u.id) && u.team === 'blue' && u.hp > 0 && !UNIT_STATS[u.kind].isVehicle,
  );
  infantry.sort(
    (a, b) => dist(a.x, a.y, vehicle.x, vehicle.y) - dist(b.x, b.y, vehicle.x, vehicle.y),
  );

  const navigation = new NavigationGrid(sim);

  for (const closestInfantry of infantry) {
    const path = navigation.findPath(
      closestInfantry,
      vehicle,
      UNIT_STATS[closestInfantry.kind].radius,
      { range: HIJACK_RANGE },
    );

    if (!path.length) continue;
    closestInfantry.hijackTargetId = vehicle.id;
    closestInfantry.holdPosition = false;
    closestInfantry.targetEntityId = null;
    closestInfantry.targetX = vehicle.x;
    closestInfantry.targetY = vehicle.y;
    closestInfantry.path = path;
    closestInfantry.attackMove = false;
    closestInfantry.idleTime = 0;
    closestInfantry.idleActivity = 'none';
    squadLine(sim, closestInfantry, RADIO_LINES.board);

    sim.particles.push({
      x: vehicle.x,
      y: vehicle.y,
      vx: 0,
      vy: 0,
      radius: 12,
      color: ORDER_COLORS.move,
      alpha: 0.95,
      life: 0.45,
      maxLife: 0.45,
      kind: 'ring',
    });

    sound.playOrder();
    return true;
  }

  return false;
}

export function stopUnits(sim: GameSimulation, unitIds: string[]) {
  for (const id of unitIds) {
    const u = sim.units.find((unit) => unit.id === id);
    if (!u || u.team !== 'blue') continue;
    u.holdPosition = true;
    u.targetX = null;
    u.targetY = null;
    u.path = [];
    u.targetEntityId = null;
    u.hijackTargetId = null;
    u.attackMove = false;
  }
}
