// Define the campaign battles and save progress between visits.

import { seedLandscape } from './landscape';
import {
  BarrelPlacement,
  BuildingPlacement,
  LevelData,
  SectorDefinition,
  TileType,
  UnitPlacement,
} from './types';

export const CAMPAIGN_PROGRESS_KEY = 'z_sector_zero_completed_v2';

export function computeSectorMap(
  width: number,
  height: number,
  sectors: SectorDefinition[],
): number[] {
  const map = new Array<number>(width * height).fill(1);
  if (sectors.length === 0) return map;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let bestId = sectors[0].id;
      let bestDist = Infinity;

      for (const s of sectors) {
        const dx = x - s.flagTileX;
        const dy = y - s.flagTileY;
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
          bestDist = d;
          bestId = s.id;
        }
      }

      map[y * width + x] = bestId;
    }
  }

  return map;
}

function createEmptyTiles(width: number, height: number): TileType[] {
  return new Array<TileType>(width * height).fill('ground');
}

function paintRect(
  tiles: TileType[],
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  type: TileType,
) {
  for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(width - 1, x1); x++) {
      tiles[y * width + x] = type;
    }
  }
}

function buildEmeraldLevel(): LevelData {
  const width = 38;
  const height = 24;
  const tiles = createEmptyTiles(width, height);

  paintRect(tiles, width, height, 18, 0, 19, 23, 'water');

  paintRect(tiles, width, height, 4, 11, 12, 12, 'road');
  paintRect(tiles, width, height, 12, 5, 13, 18, 'road');
  paintRect(tiles, width, height, 13, 5, 16, 6, 'road');
  paintRect(tiles, width, height, 13, 17, 16, 18, 'road');

  paintRect(tiles, width, height, 21, 5, 24, 6, 'road');
  paintRect(tiles, width, height, 21, 17, 24, 18, 'road');
  paintRect(tiles, width, height, 24, 5, 25, 18, 'road');
  paintRect(tiles, width, height, 25, 11, 33, 12, 'road');

  paintRect(tiles, width, height, 9, 3, 10, 4, 'rock');
  paintRect(tiles, width, height, 9, 19, 10, 20, 'rock');
  paintRect(tiles, width, height, 27, 3, 28, 4, 'rock');
  paintRect(tiles, width, height, 27, 19, 28, 20, 'rock');
  paintRect(tiles, width, height, 15, 10, 16, 13, 'rock');
  paintRect(tiles, width, height, 21, 10, 22, 13, 'rock');

  const sectors: SectorDefinition[] = [
    { id: 1, name: 'Sapphire Gate', flagTileX: 7, flagTileY: 11, initialTeam: 'blue' },
    { id: 2, name: 'North Meadow', flagTileX: 14, flagTileY: 4, initialTeam: 'neutral' },
    { id: 3, name: 'South Crossing', flagTileX: 14, flagTileY: 19, initialTeam: 'neutral' },
    { id: 4, name: 'East Ford', flagTileX: 23, flagTileY: 4, initialTeam: 'neutral' },
    { id: 5, name: 'Sunken Shrine', flagTileX: 23, flagTileY: 19, initialTeam: 'neutral' },
    { id: 6, name: 'Crimson Keep', flagTileX: 30, flagTileY: 11, initialTeam: 'red' },
  ];

  const buildings: BuildingPlacement[] = [
    { id: 'b1', kind: 'fort', tileX: 2, tileY: 10, team: 'blue' },
    { id: 'b2', kind: 'robot_factory', tileX: 5, tileY: 6, team: 'blue', producing: 'grunt' },
    { id: 'b3', kind: 'robot_factory', tileX: 12, tileY: 1, team: 'neutral', producing: 'tough' },
    {
      id: 'b4',
      kind: 'vehicle_factory',
      tileX: 13,
      tileY: 20,
      team: 'neutral',
      producing: 'light_tank',
    },
    { id: 'b5', kind: 'vehicle_factory', tileX: 22, tileY: 1, team: 'neutral', producing: 'jeep' },
    { id: 'b6', kind: 'robot_factory', tileX: 22, tileY: 20, team: 'neutral', producing: 'sniper' },
    { id: 'b7', kind: 'robot_factory', tileX: 30, tileY: 15, team: 'red', producing: 'grunt' },
    { id: 'b8', kind: 'fort', tileX: 33, tileY: 10, team: 'red' },
  ];

  const units: UnitPlacement[] = [
    { id: 'u1', kind: 'grunt', tileX: 7, tileY: 10, team: 'blue' },
    { id: 'u2', kind: 'grunt', tileX: 8, tileY: 13, team: 'blue' },
    { id: 'u3', kind: 'sniper', tileX: 7, tileY: 15, team: 'blue' },
    { id: 'u4', kind: 'jeep', tileX: 10, tileY: 11, team: 'blue' },
    { id: 'u5', kind: 'light_tank', tileX: 16, tileY: 7, team: 'neutral' },
    { id: 'u6', kind: 'light_tank', tileX: 21, tileY: 16, team: 'neutral' },
    { id: 'u7', kind: 'grunt', tileX: 29, tileY: 10, team: 'red' },
    { id: 'u8', kind: 'grunt', tileX: 28, tileY: 13, team: 'red' },
    { id: 'u9', kind: 'jeep', tileX: 26, tileY: 11, team: 'red' },
  ];

  const barrels: BarrelPlacement[] = [
    { id: 'br1', tileX: 16, tileY: 4 },
    { id: 'br2', tileX: 21, tileY: 19 },
    { id: 'br3', tileX: 16, tileY: 16 },
    { id: 'br4', tileX: 21, tileY: 7 },
  ];

  return {
    id: 'campaign_1_emerald',
    name: 'Emerald Riverlands',
    subtitle: 'First Landing',
    biome: 'desert',
    width,
    height,
    tiles,
    sectorMap: computeSectorMap(width, height, sectors),
    sectors,
    buildings,
    units,
    barrels,
    aiDifficulty: 'practice',
    briefing: 'Claim river shrines, build crossings with your gold, and smash the Crimson Citadel.',
  };
}

function buildVolcanicLevel(): LevelData {
  const width = 42;
  const height = 26;
  const tiles = createEmptyTiles(width, height);

  paintRect(tiles, width, height, 13, 0, 14, 9, 'rock');
  paintRect(tiles, width, height, 13, 16, 14, 25, 'rock');
  paintRect(tiles, width, height, 27, 0, 28, 9, 'rock');
  paintRect(tiles, width, height, 27, 16, 28, 25, 'rock');

  paintRect(tiles, width, height, 20, 0, 21, 25, 'water');

  paintRect(tiles, width, height, 5, 12, 18, 13, 'road');
  paintRect(tiles, width, height, 23, 12, 36, 13, 'road');
  paintRect(tiles, width, height, 16, 4, 17, 21, 'road');
  paintRect(tiles, width, height, 24, 4, 25, 21, 'road');

  const sectors: SectorDefinition[] = [
    { id: 1, name: 'West Bastion', flagTileX: 8, flagTileY: 12, initialTeam: 'blue' },
    { id: 2, name: 'North Crater', flagTileX: 16, flagTileY: 3, initialTeam: 'neutral' },
    { id: 3, name: 'Magma Span', flagTileX: 17, flagTileY: 12, initialTeam: 'neutral' },
    { id: 4, name: 'Ash Valley', flagTileX: 16, flagTileY: 22, initialTeam: 'neutral' },
    { id: 5, name: 'Obsidian Ridge', flagTileX: 25, flagTileY: 3, initialTeam: 'neutral' },
    { id: 6, name: 'East Approach', flagTileX: 24, flagTileY: 12, initialTeam: 'neutral' },
    { id: 7, name: 'Sulfur Rift', flagTileX: 25, flagTileY: 22, initialTeam: 'neutral' },
    { id: 8, name: 'Ember Throne', flagTileX: 33, flagTileY: 12, initialTeam: 'red' },
  ];

  const buildings: BuildingPlacement[] = [
    { id: 'vb1', kind: 'fort', tileX: 2, tileY: 11, team: 'blue' },
    { id: 'vb2', kind: 'robot_factory', tileX: 6, tileY: 7, team: 'blue', producing: 'sniper' },
    {
      id: 'vb3',
      kind: 'vehicle_factory',
      tileX: 6,
      tileY: 16,
      team: 'blue',
      producing: 'light_tank',
    },

    { id: 'vb4', kind: 'robot_factory', tileX: 15, tileY: 0, team: 'neutral', producing: 'pyro' },
    { id: 'vb5', kind: 'turret', tileX: 18, tileY: 10, team: 'neutral' },
    {
      id: 'vb6',
      kind: 'vehicle_factory',
      tileX: 15,
      tileY: 23,
      team: 'neutral',
      producing: 'med_tank',
    },

    {
      id: 'vb7',
      kind: 'vehicle_factory',
      tileX: 23,
      tileY: 0,
      team: 'neutral',
      producing: 'med_tank',
    },
    { id: 'vb8', kind: 'turret', tileX: 23, tileY: 14, team: 'neutral' },
    { id: 'vb9', kind: 'robot_factory', tileX: 23, tileY: 23, team: 'neutral', producing: 'tough' },

    { id: 'vb10', kind: 'robot_factory', tileX: 33, tileY: 7, team: 'red', producing: 'grunt' },
    {
      id: 'vb11',
      kind: 'vehicle_factory',
      tileX: 33,
      tileY: 16,
      team: 'red',
      producing: 'light_tank',
    },
    { id: 'vb12', kind: 'fort', tileX: 37, tileY: 11, team: 'red' },
  ];

  const units: UnitPlacement[] = [
    { id: 'vu1', kind: 'sniper', tileX: 9, tileY: 11, team: 'blue' },
    { id: 'vu2', kind: 'grunt', tileX: 9, tileY: 14, team: 'blue' },
    { id: 'vu3', kind: 'tough', tileX: 10, tileY: 12, team: 'blue' },
    { id: 'vu4', kind: 'med_tank', tileX: 18, tileY: 14, team: 'neutral' },
    { id: 'vu5', kind: 'med_tank', tileX: 23, tileY: 10, team: 'neutral' },
    { id: 'vu6', kind: 'grunt', tileX: 32, tileY: 11, team: 'red' },
    { id: 'vu7', kind: 'tough', tileX: 32, tileY: 14, team: 'red' },
    { id: 'vu8', kind: 'light_tank', tileX: 30, tileY: 12, team: 'red' },
  ];

  const barrels: BarrelPlacement[] = [
    { id: 'vbr1', tileX: 18, tileY: 6 },
    { id: 'vbr2', tileX: 23, tileY: 19 },
    { id: 'vbr3', tileX: 18, tileY: 19 },
    { id: 'vbr4', tileX: 23, tileY: 6 },
  ];

  return {
    id: 'campaign_2_volcanic',
    name: 'Ember Caldera',
    subtitle: 'Lava Crossing',
    biome: 'volcanic',
    width,
    height,
    tiles,
    sectorMap: computeSectorMap(width, height, sectors),
    sectors,
    buildings,
    units,
    barrels,
    aiDifficulty: 'normal',
    briefing:
      'Spend gold to cross the magma channels and use Marksmen to pick off the Crimson siege crews.',
  };
}

function buildArcticLevel(): LevelData {
  const width = 44;
  const height = 28;
  const tiles = createEmptyTiles(width, height);

  paintRect(tiles, width, height, 15, 0, 16, 27, 'water');
  paintRect(tiles, width, height, 27, 0, 28, 27, 'water');

  paintRect(tiles, width, height, 20, 9, 23, 10, 'rock');
  paintRect(tiles, width, height, 20, 17, 23, 18, 'rock');

  paintRect(tiles, width, height, 6, 13, 14, 14, 'road');
  paintRect(tiles, width, height, 18, 13, 25, 14, 'road');
  paintRect(tiles, width, height, 30, 13, 37, 14, 'road');

  const sectors: SectorDefinition[] = [
    { id: 1, name: 'West Shore', flagTileX: 9, flagTileY: 13, initialTeam: 'blue' },
    { id: 2, name: 'North Glacier', flagTileX: 11, flagTileY: 5, initialTeam: 'neutral' },
    { id: 3, name: 'South Drift', flagTileX: 11, flagTileY: 22, initialTeam: 'neutral' },
    { id: 4, name: 'Frost Island', flagTileX: 21, flagTileY: 13, initialTeam: 'neutral' },
    { id: 5, name: 'North Iceberg', flagTileX: 32, flagTileY: 5, initialTeam: 'neutral' },
    { id: 6, name: 'South Ridge', flagTileX: 32, flagTileY: 22, initialTeam: 'neutral' },
    { id: 7, name: 'East Shore', flagTileX: 34, flagTileY: 13, initialTeam: 'red' },
  ];

  const buildings: BuildingPlacement[] = [
    { id: 'ab1', kind: 'fort', tileX: 2, tileY: 12, team: 'blue' },
    { id: 'ab2', kind: 'robot_factory', tileX: 6, tileY: 7, team: 'blue', producing: 'laser' },
    { id: 'ab3', kind: 'vehicle_factory', tileX: 6, tileY: 18, team: 'blue', producing: 'jeep' },
    { id: 'ab4', kind: 'turret', tileX: 13, tileY: 12, team: 'blue' },

    {
      id: 'ab5',
      kind: 'vehicle_factory',
      tileX: 20,
      tileY: 3,
      team: 'neutral',
      producing: 'heavy_tank',
    },
    {
      id: 'ab6',
      kind: 'robot_factory',
      tileX: 20,
      tileY: 22,
      team: 'neutral',
      producing: 'sniper',
    },
    { id: 'ab7', kind: 'turret', tileX: 19, tileY: 13, team: 'neutral' },
    { id: 'ab8', kind: 'turret', tileX: 24, tileY: 13, team: 'neutral' },

    { id: 'ab9', kind: 'turret', tileX: 30, tileY: 12, team: 'red' },
    { id: 'ab10', kind: 'robot_factory', tileX: 35, tileY: 7, team: 'red', producing: 'laser' },
    {
      id: 'ab11',
      kind: 'vehicle_factory',
      tileX: 35,
      tileY: 18,
      team: 'red',
      producing: 'med_tank',
    },
    { id: 'ab12', kind: 'fort', tileX: 39, tileY: 12, team: 'red' },
  ];

  const units: UnitPlacement[] = [
    { id: 'au1', kind: 'laser', tileX: 9, tileY: 11, team: 'blue' },
    { id: 'au2', kind: 'sniper', tileX: 10, tileY: 15, team: 'blue' },
    { id: 'au3', kind: 'light_tank', tileX: 11, tileY: 13, team: 'blue' },
    { id: 'au4', kind: 'heavy_tank', tileX: 21, tileY: 15, team: 'neutral' },
    { id: 'au5', kind: 'mml', tileX: 21, tileY: 11, team: 'neutral' },
    { id: 'au6', kind: 'laser', tileX: 34, tileY: 11, team: 'red' },
    { id: 'au7', kind: 'tough', tileX: 33, tileY: 15, team: 'red' },
    { id: 'au8', kind: 'med_tank', tileX: 31, tileY: 13, team: 'red' },
  ];

  const barrels: BarrelPlacement[] = [
    { id: 'abr1', tileX: 18, tileY: 7 },
    { id: 'abr2', tileX: 25, tileY: 20 },
    { id: 'abr3', tileX: 18, tileY: 20 },
    { id: 'abr4', tileX: 25, tileY: 7 },
  ];

  return {
    id: 'campaign_3_arctic',
    name: 'Frostspire Isles',
    subtitle: 'Colossus Island',
    biome: 'arctic',
    width,
    height,
    tiles,
    sectorMap: computeSectorMap(width, height, sectors),
    sectors,
    buildings,
    units,
    barrels,
    aiDifficulty: 'normal',
    briefing:
      'Empty Colossus and Skyfire units sit on the central island. Claim Frost Island to turn its turrets.',
  };
}

function buildIndustrialLevel(): LevelData {
  const width = 46;
  const height = 28;
  const tiles = createEmptyTiles(width, height);

  paintRect(tiles, width, height, 11, 4, 12, 10, 'rock');
  paintRect(tiles, width, height, 11, 17, 12, 23, 'rock');
  paintRect(tiles, width, height, 33, 4, 34, 10, 'rock');
  paintRect(tiles, width, height, 33, 17, 34, 23, 'rock');

  paintRect(tiles, width, height, 22, 0, 23, 8, 'water');
  paintRect(tiles, width, height, 22, 19, 23, 27, 'water');

  paintRect(tiles, width, height, 5, 13, 40, 14, 'road');
  paintRect(tiles, width, height, 15, 4, 30, 5, 'road');
  paintRect(tiles, width, height, 15, 22, 30, 23, 'road');
  paintRect(tiles, width, height, 15, 5, 16, 22, 'road');
  paintRect(tiles, width, height, 29, 5, 30, 22, 'road');

  const sectors: SectorDefinition[] = [
    { id: 1, name: 'Sapphire HQ', flagTileX: 7, flagTileY: 13, initialTeam: 'blue' },
    { id: 2, name: 'North Forge', flagTileX: 16, flagTileY: 4, initialTeam: 'neutral' },
    { id: 3, name: 'South Armory', flagTileX: 16, flagTileY: 23, initialTeam: 'neutral' },
    { id: 4, name: 'Aether Core', flagTileX: 23, flagTileY: 13, initialTeam: 'neutral' },
    { id: 5, name: 'North Reactor', flagTileX: 29, flagTileY: 4, initialTeam: 'red' },
    { id: 6, name: 'South Reactor', flagTileX: 29, flagTileY: 23, initialTeam: 'red' },
    { id: 7, name: 'Crimson HQ', flagTileX: 38, flagTileY: 13, initialTeam: 'red' },
  ];

  const buildings: BuildingPlacement[] = [
    { id: 'ib1', kind: 'fort', tileX: 2, tileY: 12, team: 'blue' },
    { id: 'ib2', kind: 'robot_factory', tileX: 5, tileY: 6, team: 'blue', producing: 'laser' },
    {
      id: 'ib3',
      kind: 'vehicle_factory',
      tileX: 5,
      tileY: 19,
      team: 'blue',
      producing: 'med_tank',
    },

    { id: 'ib4', kind: 'robot_factory', tileX: 14, tileY: 1, team: 'neutral', producing: 'tough' },
    {
      id: 'ib5',
      kind: 'vehicle_factory',
      tileX: 14,
      tileY: 24,
      team: 'neutral',
      producing: 'light_tank',
    },
    {
      id: 'ib6',
      kind: 'vehicle_factory',
      tileX: 21,
      tileY: 10,
      team: 'neutral',
      producing: 'heavy_tank',
    },
    { id: 'ib7', kind: 'turret', tileX: 20, tileY: 13, team: 'neutral' },
    { id: 'ib8', kind: 'turret', tileX: 25, tileY: 13, team: 'neutral' },

    { id: 'ib9', kind: 'robot_factory', tileX: 28, tileY: 1, team: 'red', producing: 'pyro' },
    { id: 'ib10', kind: 'vehicle_factory', tileX: 28, tileY: 24, team: 'red', producing: 'mml' },
    { id: 'ib11', kind: 'turret', tileX: 35, tileY: 11, team: 'red' },
    { id: 'ib12', kind: 'turret', tileX: 35, tileY: 16, team: 'red' },
    { id: 'ib13', kind: 'robot_factory', tileX: 38, tileY: 6, team: 'red', producing: 'laser' },
    {
      id: 'ib14',
      kind: 'vehicle_factory',
      tileX: 38,
      tileY: 19,
      team: 'red',
      producing: 'heavy_tank',
    },
    { id: 'ib15', kind: 'fort', tileX: 41, tileY: 12, team: 'red' },
  ];

  const units: UnitPlacement[] = [
    { id: 'iu1', kind: 'laser', tileX: 8, tileY: 11, team: 'blue' },
    { id: 'iu2', kind: 'tough', tileX: 8, tileY: 15, team: 'blue' },
    { id: 'iu3', kind: 'med_tank', tileX: 10, tileY: 13, team: 'blue' },
    { id: 'iu4', kind: 'sniper', tileX: 9, tileY: 13, team: 'blue' },

    { id: 'iu5', kind: 'heavy_tank', tileX: 22, tileY: 16, team: 'neutral' },
    { id: 'iu6', kind: 'jeep', tileX: 22, tileY: 8, team: 'neutral' },

    { id: 'iu7', kind: 'heavy_tank', tileX: 36, tileY: 13, team: 'red' },
    { id: 'iu8', kind: 'laser', tileX: 36, tileY: 12, team: 'red' },
    { id: 'iu9', kind: 'sniper', tileX: 36, tileY: 15, team: 'red' },
    { id: 'iu10', kind: 'mml', tileX: 37, tileY: 14, team: 'red' },
  ];

  const barrels: BarrelPlacement[] = [
    { id: 'ibr1', tileX: 19, tileY: 11 },
    { id: 'ibr2', tileX: 19, tileY: 16 },
    { id: 'ibr3', tileX: 26, tileY: 11 },
    { id: 'ibr4', tileX: 26, tileY: 16 },
    { id: 'ibr5', tileX: 34, tileY: 13 },
  ];

  return {
    id: 'campaign_4_citadel',
    name: 'Aether Citadel',
    subtitle: 'Final Siege',
    biome: 'industrial',
    width,
    height,
    tiles,
    sectorMap: computeSectorMap(width, height, sectors),
    sectors,
    buildings,
    units,
    barrels,
    aiDifficulty: 'hard',
    briefing:
      'Crimson controls both eastern reactors. Seize the Aether Core foundry and shatter their Citadel.',
  };
}

export const CAMPAIGN_LEVELS: LevelData[] = [
  buildEmeraldLevel(),
  buildVolcanicLevel(),
  buildArcticLevel(),
  buildIndustrialLevel(),
].map((level, index) => seedLandscape(level, 1907 + index * 47));

export function loadCompletedLevels(): string[] {
  try {
    const raw = localStorage.getItem(CAMPAIGN_PROGRESS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function markLevelCompleted(levelId: string): string[] {
  const prev = loadCompletedLevels();
  if (prev.includes(levelId)) return prev;
  const next = [...prev, levelId];

  try {
    localStorage.setItem(CAMPAIGN_PROGRESS_KEY, JSON.stringify(next));
  } catch {
    // Progress stays in memory when the browser blocks local storage.
  }

  return next;
}
