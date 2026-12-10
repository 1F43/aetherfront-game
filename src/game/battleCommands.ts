// Turn a selection and a clicked target into orders for the squad or factory.

import { citadels } from './citadel';
import { canDamageBuildings, isBuildingTarget } from './combat';
import { BUILDING_STATS, UNIT_STATS } from './constants';
import { orderUnitsAttack, orderUnitsHijack, orderUnitsMove, setFactoryRally } from './engine';
import type { BattleTarget } from './three/picking';
import type { GameSimulation } from './types';

export function selectedSquads(sim: GameSimulation) {
  return sim.units.filter((unit) => unit.selected && unit.team === 'blue' && unit.hp > 0);
}

export function selectedFactory(sim: GameSimulation, id: string | null) {
  return sim.buildings.find(
    (b) =>
      b.id === id &&
      b.team === 'blue' &&
      (b.kind === 'robot_factory' || b.kind === 'vehicle_factory'),
  );
}

export function describeTarget(
  sim: GameSimulation,
  selectedId: string | null,
  target: BattleTarget,
  attackMove: boolean,
) {
  const squads = selectedSquads(sim);
  const hasSquads = squads.length > 0;

  switch (target.kind) {
    case 'unit': {
      const unit = target.entity;
      const name = UNIT_STATS[unit.kind].name;
      if (unit.team === 'blue') return `Select ${name}`;
      if (unit.team === 'red') return hasSquads ? `Attack ${name}` : name;
      if (!UNIT_STATS[unit.kind].isVehicle) return name;

      return squads.some((squad) => !UNIT_STATS[squad.kind].isVehicle)
        ? `Board ${name}`
        : `Empty ${name} · select infantry to board`;
    }

    case 'building': {
      const building = target.entity;
      const name =
        building.kind === 'fort'
          ? citadels[building.citadelTier ?? 1].name
          : BUILDING_STATS[building.kind].name;
      if (building.team === 'blue')
        return hasSquads && attackMove ? `Attack friendly ${name}` : `Select ${name}`;
      if (building.team === 'red' && hasSquads) return `Attack ${name}`;

      return building.team === 'neutral' ? `${name} · capture its shrine to take control` : name;
    }
    case 'shrine':
      if (!hasSquads) return `${target.entity.name} · select squads to issue an order`;
      return `${target.entity.team === 'blue' ? 'Defend' : 'Capture'} ${target.entity.name}`;
    case 'resident':
      return !hasSquads
        ? 'Villager'
        : attackMove
          ? 'Attack villager'
          : 'Villager · right-click to attack';

    case 'barrel':
      if (target.entity.terrainTile !== undefined) return 'Clear the marked obstacle';
      if (target.entity.kind === 'deadfall')
        return hasSquads
          ? 'Clear fallen timber to open a path'
          : 'Fallen timber · select a squad to clear';
      return hasSquads ? 'Attack explosive cache' : 'Explosive cache';

    case 'ground': {
      const tx = Math.floor(target.x / sim.tileSize);
      const ty = Math.floor(target.y / sim.tileSize);
      const tile =
        tx >= 0 && ty >= 0 && tx < sim.level.width && ty < sim.level.height
          ? sim.level.tiles[ty * sim.level.width + tx]
          : null;
      if (tile === 'village') return 'Village cottage · squads go around the building';
      if (tile === 'forest') return 'Dense woodland · squads go around the trees';
      if (selectedFactory(sim, selectedId)) return 'Right-click to set a rally point';
      if (hasSquads) return attackMove ? 'Click to attack-move' : 'Right-click to move';

      return 'Drag to pan · WASD to move view · click a squad';
    }
  }
}

export function issueOrder(
  sim: GameSimulation,
  selectedId: string | null,
  target: BattleTarget,
  attackMove: boolean,
) {
  const squads = selectedSquads(sim);
  const ids = squads.map((u) => u.id);
  if (!ids.length) {
    if (target.kind === 'ground' && selectedId && selectedFactory(sim, selectedId)) {
      return setFactoryRally(sim, selectedId, target.x, target.y)
        ? { sent: true, message: 'Rally point set' }
        : { sent: false, message: 'Choose open ground for the rally point' };
    }

    return { sent: false, message: 'Select a squad to give an order' };
  }

  const description = describeTarget(sim, selectedId, target, attackMove);

  const attackTarget = (id: string, allowFriendlyBuilding = false) => {
    if (
      (target.kind === 'building' || target.kind === 'barrel') &&
      isBuildingTarget(sim, target.entity) &&
      !squads.some((u) => canDamageBuildings(u.kind))
    ) {
      return {
        sent: false,
        message: 'Select Bombardiers or a siege engine to attack this building',
      };
    }

    return orderUnitsAttack(sim, ids, id, allowFriendlyBuilding)
      ? { sent: true, message: description }
      : { sent: false, message: 'No route into attack range' };
  };

  switch (target.kind) {
    case 'shrine':
      return orderUnitsMove(sim, ids, target.entity.flagX, target.entity.flagY, true, true)
        ? { sent: true, message: description }
        : { sent: false, message: 'No route to this shrine' };

    case 'unit':
      if (target.entity.team === 'neutral' && UNIT_STATS[target.entity.kind].isVehicle) {
        const sent = orderUnitsHijack(sim, ids, target.entity.id);
        return {
          sent,
          message: sent
            ? description
            : description.startsWith('Board')
              ? 'No route to this vehicle'
              : description,
        };
      }
      if (target.entity.team === 'red') {
        return attackTarget(target.entity.id);
      }
      break;
    case 'building':
      if (target.entity.team === 'red' || (attackMove && target.entity.team === 'blue')) {
        return attackTarget(target.entity.id, target.entity.team === 'blue');
      }
      break;
    case 'resident':
      if (attackMove) return attackTarget(target.entity.id);
      break;
    case 'barrel':
      return attackTarget(target.entity.id);
    case 'ground':
      return orderUnitsMove(sim, ids, target.x, target.y, attackMove)
        ? { sent: true, message: attackMove ? 'Attack-move ordered' : 'Move ordered' }
        : { sent: false, message: 'No route to that location' };
  }

  return { sent: false, message: description };
}
