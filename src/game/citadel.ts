// Citadel tiers and income from forts and occupied villages.

import type { BuildingEntity, GameSimulation } from './types';

export type CitadelTier = 1 | 2 | 3;
export const citadels = {
  1: { name: 'Counting House', hp: 500, income: 0.25, cost: 0 },
  2: { name: 'Bailiff’s Hall', hp: 1000, income: 0.5, cost: 100 },
  3: { name: 'Crown Keep', hp: 1650, income: 0.75, cost: 200 },
} as const;

export function nextCitadelTier(building: BuildingEntity): CitadelTier | undefined {
  if (building.kind !== 'fort') return;
  const tier = building.citadelTier ?? 1;
  return tier === 1 ? 2 : tier === 2 ? 3 : undefined;
}

export function incomeRates(sim: GameSimulation) {
  const rates = { blue: 0, red: 0 };

  for (const building of sim.buildings) {
    if (
      building.kind === 'fort' &&
      building.hp > 0 &&
      !building.construction &&
      building.team !== 'neutral'
    )
      rates[building.team] += citadels[building.citadelTier ?? 1].income;
  }

  for (const resident of sim.residents) {
    if (resident.hp <= 0) continue;
    const owner = sim.sectors.find((sector) => sector.id === resident.sector)?.team;
    if (owner && owner !== 'neutral') rates[owner] += 1;
  }

  return rates;
}
