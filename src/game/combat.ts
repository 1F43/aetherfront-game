// Choose targets, fire weapons and apply damage when projectiles hit.

import { breakVillageSite, harmResident } from './villageLife';
import { sound } from './audio';
import { cellAt, fuelAt, igniteImpact } from './fireState';
import { pushRadio, randItem } from './communications';
import { BUILDING_DAMAGE_MULTIPLIER, RADIO_LINES, TILE_SIZE, UNIT_STATS } from './constants';
import { DIFFICULTIES } from './difficulty';
import { clamp, dist, distanceToGoal } from './navigation';
import type {
  BarrelEntity,
  BuildingEntity,
  GameSimulation,
  ProjectileKind,
  Resident,
  Team,
  UnitEntity,
  UnitKind,
} from './types';

type CombatTarget = UnitEntity | BuildingEntity | BarrelEntity | Resident;

export function isBuildingTarget(sim: GameSimulation, target: CombatTarget) {
  if ('w' in target) return true;
  if (!('terrainTile' in target) || target.terrainTile === undefined) return false;
  return (
    sim.level.tiles[target.terrainTile] === 'village' ||
    sim.villageSites.get(target.terrainTile)?.phase === 'building'
  );
}

function isSiegeProjectile(kind: ProjectileKind | null) {
  return kind === 'firepot' || kind === 'shell' || kind === 'rocket';
}

export function canDamageBuildings(kind: UnitKind) {
  return isSiegeProjectile(UNIT_STATS[kind].projectile);
}

export function spawnExplosion(
  sim: GameSimulation,
  x: number,
  y: number,
  radius: number,
  damage: number,
  driverDamage: number,
  attackerTeam: Team,
  {
    large = false,
    damagesBuildings = false,
    directBuilding,
  }: {
    large?: boolean;
    damagesBuildings?: boolean;
    directBuilding?: BuildingEntity;
  } = {},
) {
  sound.playExplosion(large);
  sim.particles.push({
    x,
    y,
    vx: 0,
    vy: 0,
    radius: large ? 22 : 12,
    color: '#1F2937',
    alpha: 0.45,
    life: 6,
    maxLife: 6,
    kind: 'scorch',
  });

  sim.particles.push({
    x,
    y,
    vx: 0,
    vy: 0,
    radius: radius * 0.85,
    color: '#F59E0B',
    alpha: 0.9,
    life: 0.28,
    maxLife: 0.28,
    kind: 'ring',
  });

  const count = large ? 16 : 8;

  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 14 + Math.random() * (large ? 65 : 38);
    sim.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      radius: (large ? 6 : 4) + Math.random() * 5,
      color: Math.random() > 0.4 ? '#F97316' : '#FACC15',
      alpha: 1,
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
      kind: 'explosion',
    });
  }

  for (let i = 0; i < (large ? 10 : 4); i++) {
    const a = i * 2.4,
      life = 0.46 + (i % 4) * 0.15;
    sim.particles.push({
      x,
      y,
      vx: Math.cos(a) * (18 + i * 4),
      vy: Math.sin(a) * (18 + i * 4),
      radius: 2 + (i % 2),
      kind: 'ember',
      color: '#ffd28b',
      alpha: 1,
      life,
      maxLife: life,
    });

    if (i % 2 === 0)
      sim.particles.push({
        x,
        y,
        vx: Math.cos(a) * 12,
        vy: Math.sin(a) * 12,
        radius: 7 + i,
        kind: 'smoke',
        color: '#756659',
        alpha: 0.56,
        life: life + 0.2,
        maxLife: life + 0.2,
      });
  }

  if (damage <= 0 || radius <= 0) return;

  for (const r of sim.residents) {
    const d = dist(x, y, r.x, r.y);
    if (d <= radius + 2) harmResident(sim, r, damage * (1 - 0.6 * Math.min(1, d / radius)));
  }

  for (const u of sim.units) {
    if (u.hp <= 0 || u.team === attackerTeam) continue;
    const d = dist(x, y, u.x, u.y);
    if (d <= radius + UNIT_STATS[u.kind].radius) {
      const falloff = 1 - Math.min(0.65, d / (radius + 25));
      damageUnit(sim, u, damage * falloff, driverDamage * falloff, attackerTeam);
    }
  }

  if (damagesBuildings) {
    for (const b of sim.buildings) {
      if (b === directBuilding || b.hp <= 0 || b.team === attackerTeam || b.team === 'neutral')
        continue;
      if (dist(x, y, b.x, b.y) <= radius + Math.max(b.w, b.h) * 0.45)
        b.hp -= damage * 0.85 * BUILDING_DAMAGE_MULTIPLIER;
    }
  }

  for (const br of sim.barrels) {
    const building = isBuildingTarget(sim, br);
    if (br.exploded || (!damagesBuildings && building)) continue;
    if (dist(x, y, br.x, br.y) <= radius + 16) {
      if (br.kind === 'deadfall' || br.terrainTile !== undefined)
        br.hp -= damage * (building ? BUILDING_DAMAGE_MULTIPLIER : 1);
      else br.hp = 0;
    }
  }
}

export function damageUnit(
  sim: GameSimulation,
  target: UnitEntity,
  hpDmg: number,
  driverDmg: number,
  attackerTeam: Team,
) {
  if (target.hp <= 0) return;
  const st = UNIT_STATS[target.kind];
  target.hp -= hpDmg;

  if (st.isVehicle && target.team !== 'neutral' && target.driverHp > 0) {
    target.driverHp -= driverDmg;
    if (target.driverHp <= 0 && target.hp > 18) {
      // With the driver gone, either side can claim the vehicle.
      const prevTeam = target.team;
      target.driverHp = 0;
      target.team = 'neutral';
      target.targetX = null;
      target.targetY = null;
      target.path = [];
      target.targetEntityId = null;
      target.selected = false;
      target.bubbleText = 'NO DRIVER!';
      target.bubbleTimer = 3.0;

      if (attackerTeam === 'blue' || prevTeam === 'blue') {
        pushRadio(
          sim,
          'Marksman',
          attackerTeam === 'blue'
            ? randItem(RADIO_LINES.driverKilled)
            : 'Our driver got sniped! Vehicle abandoned!',
          attackerTeam === 'blue' ? 'cheeky' : 'alert',
        );
      }
    }
  }

  if (target.hp <= 0) {
    if (target.team === 'red') {
      sim.stats.enemyUnitsDestroyed++;
    }
    if (st.isVehicle)
      spawnExplosion(sim, target.x, target.y, 46, 0, 0, attackerTeam, { large: true });
    else
      sim.particles.push({
        x: target.x,
        y: target.y,
        vx: 0,
        vy: 0,
        radius: 5,
        kind: 'smoke',
        color: '#97826c',
        alpha: 0.5,
        life: 0.42,
        maxLife: 0.42,
      });
  }
}

export function fireWeapon(
  sim: GameSimulation,
  shooterX: number,
  shooterY: number,
  angle: number,
  targetX: number,
  targetY: number,
  kind: UnitKind | 'turret' | 'fort',
  team: Team,
  friendlyBuildingId?: string,
  residentTargetId?: string,
) {
  const isBuilding = kind === 'turret' || kind === 'fort';
  const projKind =
    kind === 'fort' ? 'rocket' : kind === 'turret' ? 'shell' : UNIT_STATS[kind].projectile;
  if (!projKind) return;
  const damageMultiplier = team === 'red' ? DIFFICULTIES[sim.level.aiDifficulty].damage : 1;
  const damage = kind === 'fort' ? 42 : kind === 'turret' ? 28 : UNIT_STATS[kind].damage;
  const driverDamage = isBuilding ? 4 : UNIT_STATS[kind].driverDamage;
  const splash = kind === 'fort' ? 28 : kind === 'turret' ? 18 : UNIT_STATS[kind].splash;

  const speedMap = {
    bullet: 480,
    laser: 640,
    sniper: 760,
    rocket: 320,
    shell: 410,
    flame: 240,
    firepot: 145,
  };

  const spd = speedMap[projKind];
  const shotDistance = dist(shooterX, shooterY, targetX, targetY);
  const muzzleDist = Math.min(isBuilding ? 18 : UNIT_STATS[kind].isVehicle ? 14 : 3, shotDistance);
  const sx = shooterX + Math.cos(angle) * muzzleDist;
  const sy = shooterY + Math.sin(angle) * muzzleDist;
  const maxLife = (shotDistance - muzzleDist) / spd;

  sim.projectiles.push({
    id: `prj_${sim.nextEntityId++}`,
    kind: projKind,
    team,
    friendlyBuildingId,
    residentTargetId,
    launchHeight: isBuilding ? 1.4 : UNIT_STATS[kind].isVehicle ? 0.95 : 0.48,
    dawn: kind === 'priest',
    x: sx,
    y: sy,
    startX: sx,
    startY: sy,
    vx: Math.cos(angle) * spd,
    vy: Math.sin(angle) * spd,
    targetX,
    targetY,
    damage: damage * damageMultiplier,
    driverDamage: driverDamage * damageMultiplier,
    splash,
    life: maxLife,
    maxLife,
  });

  if (kind === 'priest' || kind === 'laser' || kind === 'pyro') {
    const color =
      kind === 'priest'
        ? '#f5bb56'
        : kind === 'pyro'
          ? '#ff9245'
          : team === 'blue'
            ? '#56b8de'
            : '#c785e1';

    sim.particles.push({
      x: shooterX,
      y: shooterY,
      vx: 0,
      vy: 0,
      kind: 'sigil',
      radius: 9,
      color,
      alpha: 0.85,
      life: 0.48,
      maxLife: 0.48,
    });

    if (kind !== 'pyro')
      sim.particles.push({
        x: shooterX,
        y: shooterY,
        vx: 0,
        vy: 0,
        kind: kind === 'priest' ? 'dawnray' : 'ribbon',
        radius: 3,
        angle,
        reach: shotDistance,
        color,
        alpha: 0.8,
        life: 0.25,
        maxLife: 0.25,
      });
  }

  if (
    team === 'blue' ||
    dist(shooterX, shooterY, sim.level.width * 22, sim.level.height * 22) < 900
  ) {
    sound.playShoot(projKind);
  }
}

export function attackRange(kind: UnitKind, target: CombatTarget) {
  const stats = UNIT_STATS[kind];
  if (stats.projectile || 'w' in target) return stats.range;
  const reach = stats.radius + stats.range;
  if ('driverHp' in target) return reach + UNIT_STATS[target.kind].radius;
  if ('home' in target) return reach + 2;

  return (
    reach + (target.kind === 'deadfall' || target.terrainTile !== undefined ? TILE_SIZE / 2 : 14)
  );
}

export function attackTarget(sim: GameSimulation, u: UnitEntity, target: CombatTarget) {
  if ('home' in target && u.targetEntityId !== target.id) return;
  if (isBuildingTarget(sim, target) && !canDamageBuildings(u.kind)) return;
  const stats = UNIT_STATS[u.kind];
  if (!stats.projectile && distanceToGoal(u, target) > attackRange(u.kind, target)) return;
  const x = 'w' in target ? clamp(u.x, target.x - target.w / 2, target.x + target.w / 2) : target.x;
  const y = 'h' in target ? clamp(u.y, target.y - target.h / 2, target.y + target.h / 2) : target.y;
  u.turretAngle = Math.atan2(y - u.y, x - u.x);
  if (!stats.isVehicle) u.angle = u.turretAngle;
  if (u.cooldown > 0) return;
  u.cooldown = 1 / stats.fireRate;
  u.recoil = 1;

  if (stats.projectile) {
    fireWeapon(
      sim,
      u.x,
      u.y,
      u.turretAngle,
      x,
      y,
      u.kind,
      u.team,
      'w' in target && target.team === u.team ? target.id : undefined,
      'home' in target ? target.id : undefined,
    );

    return;
  }

  const multiplier = u.team === 'red' ? DIFFICULTIES[sim.level.aiDifficulty].damage : 1;
  if ('driverHp' in target) {
    damageUnit(sim, target, stats.damage * multiplier, stats.driverDamage * multiplier, u.team);
  } else if ('home' in target) {
    harmResident(sim, target, stats.damage * multiplier);
  } else {
    target.hp -= stats.damage * multiplier;
  }

  sim.particles.push({
    x: u.x,
    y: u.y,
    vx: 0,
    vy: 0,
    angle: u.angle,
    radius: stats.radius + stats.range + 2,
    color: '#fff1bd',
    alpha: 0.95,
    life: 0.24,
    maxLife: 0.24,
    kind: 'slash',
  });
}

export function findBestTargetForUnit(sim: GameSimulation, u: UnitEntity): CombatTarget | null {
  const st = UNIT_STATS[u.kind];
  const damagesBuildings = canDamageBuildings(u.kind);
  const canCloseForMelee =
    !st.projectile && !u.holdPosition && !u.hijackTargetId && (u.attackMove || !u.path.length);
  let bestScore = -Infinity;
  let best: CombatTarget | null = null;

  if (u.targetEntityId) {
    const targetUnit = sim.units.find(
      (t) => t.id === u.targetEntityId && t.hp > 0 && t.team !== u.team && t.team !== 'neutral',
    );
    if (targetUnit) return targetUnit;

    const targetBld =
      damagesBuildings &&
      sim.buildings.find(
        (b) =>
          b.id === u.targetEntityId &&
          b.hp > 0 &&
          (b.team !== u.team || (u.team === 'blue' && u.attackFriendlyBuilding)),
      );

    if (targetBld) return targetBld;
    const targetBarrel = sim.barrels.find(
      (br) =>
        br.id === u.targetEntityId &&
        !br.exploded &&
        br.hp > 0 &&
        (damagesBuildings || !isBuildingTarget(sim, br)),
    );

    if (targetBarrel) return targetBarrel;
    const resident = sim.residents.find((r) => r.hp > 0 && r.id === u.targetEntityId);
    if (resident) return resident;
    u.targetEntityId = null;
  }

  for (const other of sim.units) {
    if (other.hp <= 0 || other.team === u.team || other.team === 'neutral') continue;
    const d = dist(u.x, u.y, other.x, other.y);
    if (d <= attackRange(u.kind, other) + (canCloseForMelee ? TILE_SIZE : 0)) {
      let score = 300 - d;
      // Prefer a crewed vehicle when a shot can take out its driver.
      if (u.kind === 'sniper' && UNIT_STATS[other.kind].isVehicle) score += 160;
      if (u.kind === 'tough' && UNIT_STATS[other.kind].isVehicle) score += 90;
      if (u.kind === 'pyro' && !UNIT_STATS[other.kind].isVehicle) score += 90;

      if (score > bestScore) {
        bestScore = score;
        best = other;
      }
    }
  }

  if (best || !damagesBuildings) return best;

  for (const b of sim.buildings) {
    if (b.hp <= 0 || b.team === u.team || b.team === 'neutral') continue;
    const d = distanceToGoal(u, b);
    if (d <= st.range) {
      const score = 200 - d + (b.kind === 'turret' ? 60 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = b;
      }
    }
  }

  return best;
}

export function updateProjectilesAndBarrels(sim: GameSimulation, dt: number) {
  for (const p of sim.projectiles) {
    p.x = dt >= p.life ? p.targetX : p.x + p.vx * dt;
    p.y = dt >= p.life ? p.targetY : p.y + p.vy * dt;
    p.life -= dt;

    if (p.kind === 'rocket' && Math.random() < 0.65) {
      sim.particles.push({
        x: p.x,
        y: p.y,
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() - 0.5) * 14,
        radius: 3.5,
        color: '#94A3B8',
        alpha: 0.6,
        life: 0.3,
        maxLife: 0.3,
        kind: 'smoke',
      });
    }

    if (p.kind === 'flame') {
      sim.particles.push({
        x: p.x,
        y: p.y,
        vx: -p.vx * 0.05,
        vy: -p.vy * 0.05,
        radius: 3,
        kind: 'explosion',
        color: '#ffa24d',
        alpha: 0.76,
        life: 0.19,
        maxLife: 0.19,
      });
    }

    if (p.kind === 'firepot' && p.life > 0) continue;
    const damagesBuildings = isSiegeProjectile(p.kind);
    let hit = false;
    let directBuilding: BuildingEntity | undefined;
    let impactX = p.x,
      impactY = p.y;

    for (const u of sim.units) {
      if (u.hp <= 0 || u.team === p.team || u.team === 'neutral') continue;
      if (dist(p.x, p.y, u.x, u.y) <= UNIT_STATS[u.kind].radius + 4) {
        hit = true;
        if (!p.splash) {
          damageUnit(sim, u, p.damage, p.driverDamage, p.team);
          sim.particles.push({
            x: p.x,
            y: p.y,
            vx: (Math.random() - 0.5) * 30,
            vy: (Math.random() - 0.5) * 30,
            radius: 3,
            color: p.dawn ? '#fff0b6' : p.kind === 'laser' ? '#9edfff' : '#FBBF24',
            alpha: 1,
            life: 0.16,
            maxLife: 0.16,
            kind: 'spark',
          });
        }

        break;
      }
    }

    if (!hit) {
      for (const b of sim.buildings) {
        if (
          b.hp <= 0 ||
          b.team === 'neutral' ||
          (b.team === p.team && b.id !== p.friendlyBuildingId)
        )
          continue;

        if (Math.abs(p.x - b.x) <= b.w / 2 && Math.abs(p.y - b.y) <= b.h / 2) {
          hit = true;
          if (damagesBuildings) {
            b.hp -= p.damage * BUILDING_DAMAGE_MULTIPLIER;
            directBuilding = b;
          }
          impactX = clamp(p.x, b.x - b.w / 2 + 0.01, b.x + b.w / 2 - 0.01);
          impactY = clamp(p.y, b.y - b.h / 2 + 0.01, b.y + b.h / 2 - 0.01);

          sim.particles.push({
            x: p.x,
            y: p.y,
            vx: (Math.random() - 0.5) * 40,
            vy: (Math.random() - 0.5) * 40,
            radius: 4,
            color: '#F59E0B',
            alpha: 1,
            life: 0.2,
            maxLife: 0.2,
            kind: 'spark',
          });

          break;
        }
      }
    }

    if (!hit) {
      for (const br of sim.barrels) {
        if (br.exploded) continue;
        if (dist(p.x, p.y, br.x, br.y) <= 14) {
          hit = true;
          if (br.terrainTile !== undefined) {
            impactX = br.x;
            impactY = br.y;
          }
          const building = isBuildingTarget(sim, br);
          if (!p.splash && (damagesBuildings || !building))
            br.hp -= p.damage * (building ? BUILDING_DAMAGE_MULTIPLIER : 1);
          break;
        }
      }
    }

    if (!hit && p.residentTargetId) {
      const resident = sim.residents.find(
        (r) => r.id === p.residentTargetId && r.hp > 0 && dist(p.x, p.y, r.x, r.y) < 5,
      );
      if (resident) {
        if (!p.splash) harmResident(sim, resident, p.damage);
        hit = true;
      }
    }

    if (hit || p.life <= 0) {
      if (p.splash > 0) {
        spawnExplosion(sim, p.x, p.y, p.splash, p.damage, p.driverDamage, p.team, {
          damagesBuildings,
          directBuilding,
        });
      }

      if (
        p.kind === 'firepot' ||
        (p.kind === 'flame' && fuelAt(sim, cellAt(sim, impactX, impactY)) !== 'structure')
      ) {
        igniteImpact(sim, impactX, impactY, p.team, p.kind === 'firepot');
      }

      p.life = -1;
    }
  }

  sim.projectiles = sim.projectiles.filter((p) => p.life > 0);

  for (const br of sim.barrels) {
    if (!br.exploded && br.hp <= 0) {
      br.exploded = true;
      if (br.terrainTile !== undefined) {
        const tile = sim.level.tiles[br.terrainTile];
        const site = sim.villageSites.get(br.terrainTile);
        if (site && site.phase !== 'ruin') {
          breakVillageSite(sim, site, sim.fire.patches.has(br.terrainTile));
          continue;
        }

        if (tile === 'bridge') {
          sim.bridgeVersion++;
          sim.bridgeAxes.delete(br.terrainTile);
        }
        sim.level.tiles[br.terrainTile] = tile === 'bridge' ? 'water' : 'ground';

        if (tile === 'forest') {
          sim.fire.trees.delete(br.terrainTile);
          sim.fire.treeRevision++;
        }
        sim.cleared.push({ index: br.terrainTile, tile });

        for (let n = 0; n < 14; n++) {
          const angle = n * 2.4;
          sim.particles.push({
            x: br.x,
            y: br.y,
            vx: Math.cos(angle) * 24,
            vy: Math.sin(angle) * 24,
            radius: 3 + (n % 4),
            color: tile === 'forest' ? '#8c744e' : '#a59a89',
            alpha: 0.9,
            life: 0.7,
            maxLife: 0.7,
            kind: 'smoke',
          });
        }
      } else if (br.kind === 'deadfall') {
        sim.deadfalls.delete(
          Math.floor(br.y / sim.tileSize) * sim.level.width + Math.floor(br.x / sim.tileSize),
        );
        sim.particles.push({
          x: br.x,
          y: br.y,
          vx: 0,
          vy: 0,
          radius: 12,
          color: '#ba9874',
          alpha: 0.7,
          life: 0.45,
          maxLife: 0.45,
          kind: 'smoke',
        });
      } else {
        spawnExplosion(sim, br.x, br.y, 76, 85, 18, 'neutral', {
          large: true,
          damagesBuildings: true,
        });
        igniteImpact(sim, br.x, br.y, 'neutral', true);
      }
    }
  }

  sim.barrels = sim.barrels.filter((br) => !br.exploded);
}

export function updateParticles(sim: GameSimulation, dt: number) {
  for (const pt of sim.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.kind === 'ring') {
      pt.radius += dt * (pt.radiusGrowth ?? 75);
    }
  }

  sim.particles = sim.particles.filter((pt) => pt.life > 0);
}
