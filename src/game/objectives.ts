// Shrine capture pauses while both armies are in range.

import { sound } from './audio';
import { pushRadio } from './communications';
import type { GameSimulation } from './types';

export const CAPTURE_RADIUS = 48;

export function updateSectors(sim: GameSimulation, dt: number) {
  for (const sector of sim.sectors) {
    let blue = 0;
    let red = 0;

    for (const unit of sim.units) {
      if (unit.hp <= 0 || Math.hypot(unit.x - sector.flagX, unit.y - sector.flagY) > CAPTURE_RADIUS)
        continue;
      if (unit.team === 'blue') blue++;
      if (unit.team === 'red') red++;
    }

    sector.contested = blue > 0 && red > 0;
    if (sector.contested) continue;

    const claimant = blue ? 'blue' : red ? 'red' : null;
    if (!claimant || claimant === sector.team) {
      sector.captureProgress = Math.max(0, sector.captureProgress - dt * 0.12);
      if (sector.captureProgress === 0) sector.captureTeam = null;
      continue;
    }

    if (sector.captureTeam !== claimant) sector.captureProgress = 0;
    sector.captureTeam = claimant;
    const pressure = 0.043 + 0.019 * Math.min(4, blue + red);
    sector.captureProgress += dt * pressure * (sector.team === 'neutral' ? 1 : 0.75);
    if (sector.captureProgress < 1) continue;

    const previousOwner = sector.team;
    sector.team = claimant;
    sector.captureTeam = null;
    sector.captureProgress = 0;

    for (const building of sim.buildings) {
      if (building.sectorId !== sector.id || building.kind === 'fort') continue;
      building.team = claimant;
      building.queue = [];
      building.productionProgress = 0;
    }

    if (claimant === 'blue') {
      sim.stats.sectorsCaptured++;
      sound.playCapture(true);
      pushRadio(sim, 'Marshal Iona', `${sector.name} secured. Forge output increased.`, 'victory');
    } else if (previousOwner === 'blue') {
      sound.playCapture(false);
      pushRadio(sim, 'Alert', `Crimson captured ${sector.name}.`, 'alert');
    }
  }
}
