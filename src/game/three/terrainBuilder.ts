// Village scenery can be rebuilt independently of the surrounding terrain.

import * as THREE from 'three';
import type { LevelData } from '../types';
import { WORLD_UNITS_PER_TILE } from '../constants';
import type { MaterialBank } from './materials';
import { landscapeDetails } from './landscapeDetails';
import { buildSettlement } from './settlement';
import { buildLandSurface } from './landSurface';
import { addScenery } from './scenery';
import { buildRegionalScenery, createRegionalKit } from './regionalScenery';
import { buildVerges } from './verges';
import type { RoadApproach } from './roadSurface';
import { regionFor } from '../generateRealm';
import { dustStructure } from './structureSnow';
import type { GroundConditions } from './groundConditions';
import type { FireState } from '../fireState';

export { WORLD_UNITS_PER_TILE };

export interface TerrainVisuals {
  group: THREE.Group;
  bounds: THREE.Box3;
  groundAt: (x: number, z: number) => number;
  heightAt: (x: number, z: number) => number;
  roadApproach: RoadApproach;
  refreshVillages: () => void;
  animate: (seconds: number) => void;
  dispose: () => void;
}

export function buildTerrain3D(
  level: LevelData,
  renderer: THREE.WebGLRenderer,
  mats: MaterialBank,
  manager: THREE.LoadingManager,
  conditions: GroundConditions,
  fire: FireState,
): TerrainVisuals {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const surface = buildLandSurface(level, anisotropy, manager, renderer, conditions);
  const { group, heightAt } = surface;
  const scenery = addScenery(group, level, surface, conditions, fire);
  const verges = buildVerges(level, surface, scenery.shrubs, conditions);
  group.add(verges.group);

  const U = WORLD_UNITS_PER_TILE;
  const details = landscapeDetails(level, heightAt);
  group.add(details.group);
  const kit = createRegionalKit(mats.architecture);
  let regional: ReturnType<typeof buildRegionalScenery> | undefined;
  let settlement: ReturnType<typeof buildSettlement> | undefined;

  function refreshVillages() {
    if (regional) {
      group.remove(regional.group);
      regional.dispose();
    }

    if (settlement) {
      group.remove(settlement.group);
      settlement.dispose();
    }
    regional = buildRegionalScenery(level, surface.groundAt, U, kit);
    settlement = buildSettlement(level, heightAt, regional.plots, mats.architecture);
    if (regionFor(level) === 'winter') dustStructure(settlement.group);
    group.add(regional.group, settlement.group);
  }

  refreshVillages();
  return {
    group,
    refreshVillages,
    bounds: surface.bounds,
    groundAt: surface.groundAt,
    roadApproach: surface.roadApproach,
    heightAt,
    animate(seconds) {
      surface.animate(seconds);
      settlement?.animate(seconds);
      scenery.animate(seconds);
      verges.animate(seconds);
    },
    dispose() {
      details.dispose();
      regional?.dispose();
      kit.dispose();
      surface.dispose();
      settlement?.dispose();
      scenery.dispose();
      verges.dispose();
    },
  };
}
