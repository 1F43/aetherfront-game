import type { BuildingEntity, BarrelEntity, Resident, SectorState, UnitEntity } from '../types';

export type BattleTarget =
  | { kind: 'unit'; entity: UnitEntity }
  | { kind: 'building'; entity: BuildingEntity }
  | { kind: 'shrine'; entity: SectorState }
  | { kind: 'resident'; entity: Resident }
  | { kind: 'barrel'; entity: BarrelEntity }
  | { kind: 'ground'; x: number; y: number };
