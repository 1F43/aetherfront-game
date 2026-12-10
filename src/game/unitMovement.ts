// Follow orders, steer around other units and decide when to stop and fight.

import { sound } from './audio';
import { attackRange, attackTarget, findBestTargetForUnit } from './combat';
import { pushRadio, randItem, squadLine } from './communications';
import { HIJACK_RANGE, RADIO_LINES, TILE_SIZE, UNIT_STATS } from './constants';
import { DIFFICULTIES } from './difficulty';
import { dist, distanceToGoal, NavigationGrid } from './navigation';
import type { GameSimulation, IdleActivity, UnitEntity } from './types';

function finishMove(u: UnitEntity) {
  u.path = [];
  u.targetX = null;
  u.targetY = null;
  u.attackMove = false;
}

const steeringAngles = [0.4, -0.4, 0.8, -0.8];

function advanceAlongPath(
  sim: GameSimulation,
  navigation: NavigationGrid,
  u: UnitEntity,
  dt: number,
  path = u.path,
  meleeTarget?: UnitEntity,
) {
  const st = UNIT_STATS[u.kind];
  while (path.length && u.x === path[0].x && u.y === path[0].y) path.shift();
  const waypoint = path[0];
  if (!waypoint) return true;

  const speed =
    st.speed *
    navigation.speedAt(u) *
    (u.team === 'red' ? DIFFICULTIES[sim.level.aiDifficulty].movement : 1);
  const dx = waypoint.x - u.x,
    dy = waypoint.y - u.y;
  const distance = Math.hypot(dx, dy);
  const travel = Math.min(speed * dt, distance);
  const angle = Math.atan2(dy, dx);
  let next =
    travel === distance
      ? waypoint
      : { x: u.x + (dx * travel) / distance, y: u.y + (dy * travel) / distance };
  if (!navigation.canTravel(u, next, st.radius)) return false;

  const lookAhead = Math.min(distance, st.radius + 18);
  if (lookAhead > travel * 2) {
    const nearby = sim.units.filter(
      (other) =>
        other !== u &&
        other !== meleeTarget &&
        other.hp > 0 &&
        dist(u.x, u.y, other.x, other.y) <
          lookAhead + st.radius + UNIT_STATS[other.kind].radius + 4,
    );

    if (nearby.length) {
      const pressure = (heading: number) => {
        const x = u.x + Math.cos(heading) * lookAhead;
        const y = u.y + Math.sin(heading) * lookAhead;
        return nearby.reduce(
          (cost, other) => {
            const gap = st.radius + UNIT_STATS[other.kind].radius + 4;
            const overlap = Math.max(0, gap - dist(x, y, other.x, other.y));
            return cost + (overlap * overlap) / gap;
          },
          lookAhead * (1 - Math.cos(heading - angle)),
        );
      };

      let best = pressure(angle);

      for (const offset of steeringAngles) {
        const heading = angle + offset;
        const score = pressure(heading);
        if (score >= best) continue;
        const step = { x: u.x + Math.cos(heading) * travel, y: u.y + Math.sin(heading) * travel };

        if (
          !navigation.canTravel(u, step, st.radius) ||
          !navigation.canTravel(step, waypoint, st.radius)
        )
          continue;
        best = score;
        next = step;
      }
    }
  }

  u.vx = (next.x - u.x) / dt;
  u.vy = (next.y - u.y) / dt;
  u.angle = Math.atan2(u.vy, u.vx);
  u.x = next.x;
  u.y = next.y;
  if (next === waypoint) path.shift();

  return true;
}

export function updateUnits(sim: GameSimulation, dt: number) {
  if (dt <= 0) return;
  const navigation = new NavigationGrid(sim);
  const moving = new Set<UnitEntity>();

  for (const u of sim.units) {
    if (u.hp <= 0) continue;
    const st = UNIT_STATS[u.kind];
    if (u.cooldown > 0) u.cooldown = Math.max(0, u.cooldown - dt);
    if (u.recoil > 0) u.recoil = Math.max(0, u.recoil - dt * 5);

    if (u.bubbleTimer > 0) {
      u.bubbleTimer -= dt;
      if (u.bubbleTimer <= 0) u.bubbleText = null;
    }

    u.vx = 0;
    u.vy = 0;
    if (u.team === 'neutral') {
      continue;
    }

    const position = navigation.recoverPosition(u, st.radius);
    if (position && position !== u) {
      u.x = position.x;
      u.y = position.y;
    }

    let targetVeh: UnitEntity | undefined;
    if (u.hijackTargetId) {
      targetVeh = sim.units.find(
        (v) => v.id === u.hijackTargetId && v.hp > 0 && v.team === 'neutral',
      );
      if (!targetVeh) {
        u.hijackTargetId = null;
        finishMove(u);
      } else {
        const d = dist(u.x, u.y, targetVeh.x, targetVeh.y);
        if (d <= HIJACK_RANGE) {
          targetVeh.team = u.team;
          targetVeh.driverHp = UNIT_STATS[targetVeh.kind].driverHp;
          targetVeh.maxDriverHp = targetVeh.driverHp;
          targetVeh.selected = u.selected;

          sim.boarded.add(u.id);
          u.hp = 0;
          if (u.team === 'blue') {
            sim.stats.vehiclesHijacked++;
            sound.playHijack();
            pushRadio(sim, 'Driver', randItem(RADIO_LINES.hijack), 'cheeky');
          }
          continue;
        } else if (u.path.length === 0) {
          u.path = navigation.findPath(u, targetVeh, st.radius, { range: HIJACK_RANGE });
          if (!u.path.length) {
            u.hijackTargetId = null;
            finishMove(u);
          }
        }
      }
    }

    const hadAttackTarget = u.targetEntityId !== null;
    const combatTarget = findBestTargetForUnit(sim, u);
    if (hadAttackTarget && !u.targetEntityId) finishMove(u);
    const hasExplicitMove = u.path.length > 0 && !u.targetEntityId;

    let shouldMove = u.path.length > 0;
    let meleeApproach: UnitEntity['path'] | undefined;
    if (combatTarget) {
      const range = attackRange(u.kind, combatTarget);
      const d = distanceToGoal(u, combatTarget);
      if (u.targetEntityId && d > range) {
        const end = u.path.at(-1);
        if (
          (!end || distanceToGoal(end, combatTarget) > range) &&
          (u.lastChaseAt === undefined || sim.stats.elapsedTime - u.lastChaseAt > 0.65)
        ) {
          u.lastChaseAt = sim.stats.elapsedTime;
          u.path = navigation.findPath(u, combatTarget, st.radius, { range });
          if (!u.path.length) {
            u.targetEntityId = null;
            finishMove(u);
          }
        }

        shouldMove = u.path.length > 0;
      } else if (d > range && !st.projectile && navigation.canTravel(u, combatTarget, st.radius)) {
        meleeApproach = [combatTarget];
        shouldMove = true;
      } else if (d <= range) {
        // A plain move order lets the squad fire without stopping.
        if (u.attackMove || u.targetEntityId || u.path.length === 0) {
          shouldMove = false;
        }
        attackTarget(sim, u, combatTarget);
      }
    }

    if (shouldMove && (meleeApproach || u.path.length > 0)) {
      moving.add(u);
      u.idleTime = 0;
      u.idleActivity = 'none';
      const meleeTarget =
        !st.projectile &&
        combatTarget &&
        'driverHp' in combatTarget &&
        (meleeApproach || u.targetEntityId)
          ? combatTarget
          : undefined;

      if (!advanceAlongPath(sim, navigation, u, dt, meleeApproach, meleeTarget) && !meleeApproach) {
        if (u.targetEntityId && combatTarget) {
          const range = attackRange(u.kind, combatTarget);
          u.path = navigation.findPath(u, combatTarget, st.radius, { range });
          u.lastChaseAt = sim.stats.elapsedTime;
          if (!u.path.length) u.targetEntityId = null;
        } else if (targetVeh && u.hijackTargetId) {
          u.path = navigation.findPath(u, targetVeh, st.radius, { range: HIJACK_RANGE });
          if (!u.path.length) u.hijackTargetId = null;
        } else {
          const end = u.path.at(-1)!;
          const goal = { x: u.targetX ?? end.x, y: u.targetY ?? end.y };
          u.path = navigation.findPath(u, goal, st.radius);
        }
      }

      if (!meleeApproach && u.path.length === 0) finishMove(u);
      if (!combatTarget || !hasExplicitMove) u.turretAngle = u.angle;
    } else {
      if (!combatTarget && !st.isVehicle) {
        u.idleTime += dt;
        if (u.idleTime > 5.5 && u.idleActivity === 'none') {
          const tx = Math.floor(u.x / TILE_SIZE);
          const ty = Math.floor(u.y / TILE_SIZE);
          let nearWater = false;

          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const nx = tx + ox;
              const ny = ty + oy;
              if (nx >= 0 && ny >= 0 && nx < sim.level.width && ny < sim.level.height) {
                if (sim.level.tiles[ny * sim.level.width + nx] === 'water') {
                  nearWater = true;
                }
              }
            }
          }

          const activities: Array<Exclude<IdleActivity, 'none'>> = nearWater
            ? ['fish', 'smoke', 'drink']
            : ['smoke', 'drink', 'cards'];
          const chosen = randItem(activities);
          u.idleActivity = chosen;

          if (Math.random() < 0.45) {
            squadLine(sim, u, RADIO_LINES.idleBubbles[chosen], true);
          }
        }
      }
    }
  }

  // Only idle units yield to separation. Moving units steer without losing route progress.
  for (let i = 0; i < sim.units.length; i++) {
    const a = sim.units[i];
    if (a.hp <= 0) continue;
    const statsA = UNIT_STATS[a.kind];

    for (let j = i + 1; j < sim.units.length; j++) {
      const b = sim.units[j];
      if (b.hp <= 0) continue;
      const yieldA = a.team !== 'neutral' && !moving.has(a);
      const yieldB = b.team !== 'neutral' && !moving.has(b);
      if (!yieldA && !yieldB) continue;
      const statsB = UNIT_STATS[b.kind];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const inMelee =
        a.team !== b.team &&
        a.team !== 'neutral' &&
        b.team !== 'neutral' &&
        (!statsA.projectile || !statsB.projectile);
      const minDist = statsA.radius + statsB.radius + (inMelee ? 0 : 2);

      if (d < minDist) {
        const push = Math.min((minDist - d) * 0.32, Math.min(statsA.speed, statsB.speed) * dt);
        const px = d > 0.001 ? (dx / d) * push : push;
        const py = d > 0.001 ? (dy / d) * push : 0;
        if (yieldA) {
          const next = { x: a.x - px, y: a.y - py };
          if (navigation.canTravel(a, next, statsA.radius)) {
            a.x = next.x;
            a.y = next.y;
          }
        }

        if (yieldB) {
          const next = { x: b.x + px, y: b.y + py };
          if (navigation.canTravel(b, next, statsB.radius)) {
            b.x = next.x;
            b.y = next.y;
          }
        }
      }
    }
  }

  sim.units = sim.units.filter((u) => u.hp > 0);
}
