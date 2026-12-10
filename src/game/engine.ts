// Battle update order for one tick, including the effects that outlast the match.

import { advanceVillageLife } from './villageLife';
import { advanceBridges } from './bridges';
import { updateParticles, updateProjectilesAndBarrels } from './combat';
import { updateSectors } from './objectives';
import { updateAi } from './opponent';
import { updateBuildings } from './production';
import { updateUnits } from './unitMovement';
import { advanceFire } from './fire';
import { advanceBattleEvents } from './battleEvents';
import type { GameSimulation } from './types';

export { createSimulation } from './simulationState';
export { getProductionSpeedMultiplier, setFactoryProduction, setFactoryRally } from './production';
export { orderUnitsMove, orderUnitsAttack, orderUnitsHijack, stopUnits } from './unitOrders';

export function stepSimulation(sim: GameSimulation, dt: number) {
  if (sim.winner) {
    updateParticles(sim, dt);
    return;
  }

  // Limit how far units can move in one step if the caller falls behind.
  const clampedDt = Math.min(dt, 0.05);
  sim.stats.elapsedTime += clampedDt;
  advanceBattleEvents(sim);

  updateSectors(sim, clampedDt);
  advanceBridges(sim, clampedDt);
  advanceVillageLife(sim, clampedDt);
  updateBuildings(sim, clampedDt);
  updateUnits(sim, clampedDt);

  for (const priest of sim.units) {
    if (priest.kind !== 'priest' || priest.hp <= 0) continue;
    const ally = sim.units.find(
      (u) =>
        u.team === priest.team &&
        u.hp > 0 &&
        u.hp < u.maxHp &&
        Math.hypot(u.x - priest.x, u.y - priest.y) < 95,
    );

    if (ally) {
      ally.hp = Math.min(ally.maxHp, ally.hp + clampedDt * 5);

      // Healing runs every tick. The beam pulses at a lower rate.
      const t = sim.stats.elapsedTime;

      if (Math.floor(t * 1.4) !== Math.floor((t - clampedDt) * 1.4)) {
        priest.recoil = Math.max(priest.recoil, 0.8);
        sim.particles.push({
          x: ally.x,
          y: ally.y,
          vx: 0,
          vy: 0,
          kind: 'sigil',
          radius: 11,
          color: '#ffe6a7',
          alpha: 0.78,
          life: 0.74,
          maxLife: 0.74,
        });

        sim.particles.push({
          x: priest.x,
          y: priest.y,
          vx: 0,
          vy: 0,
          kind: 'dawnray',
          angle: Math.atan2(ally.y - priest.y, ally.x - priest.x),
          reach: Math.hypot(ally.x - priest.x, ally.y - priest.y),
          radius: 3,
          color: '#ffe6a7',
          alpha: 0.7,
          life: 0.42,
          maxLife: 0.42,
        });
      }
    }
  }

  updateProjectilesAndBarrels(sim, clampedDt);
  advanceFire(sim);
  updateParticles(sim, clampedDt);
  updateAi(sim, clampedDt);
}
