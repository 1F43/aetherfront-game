// Each battle starts with a fresh set of entities from the level layout.

import { BUILDING_STATS, TILE_SIZE, UNIT_STATS, WORLD_UNITS_PER_TILE } from './constants';
import { DIFFICULTIES, normalizeDifficulty } from './difficulty';
import { clamp } from './navigation';
import { populateVillages } from './villageLife';
import { citadels } from './citadel';
import { createFireState } from './fireState';
import { regionFor } from './generateRealm';
import { BattleWeather } from './weather';
import { createBattleEvents } from './battleEvents';
import type {
  BuildingEntity,
  GameSimulation,
  LevelData,
  Team,
  UnitEntity,
  UnitKind,
} from './types';

export function createSimulation(
  level: LevelData,
  weatherSeed = Math.floor(Math.random() * 4294967296),
): GameSimulation {
  let nextEntityId = 1;
  const genId = (prefix: string) => `${prefix}_${nextEntityId++}`;

  const sectors = level.sectors.map((s) => ({
    id: s.id,
    name: s.name,
    flagX: (s.flagTileX + 0.5) * TILE_SIZE,
    flagY: (s.flagTileY + 0.5) * TILE_SIZE,
    team: s.initialTeam,
    captureTeam: null as Team | null,
    captureProgress: 0,
    contested: false,
  }));

  const buildings: BuildingEntity[] = level.buildings.map((b) => {
    const st = BUILDING_STATS[b.kind];
    const fort = b.kind === 'fort';
    const w = (fort ? 1 : st.wTiles) * TILE_SIZE;
    const h = (fort ? 1 : st.hTiles) * TILE_SIZE;
    const tileX = b.tileX + (fort ? 1 : 0),
      tileY = b.tileY + (fort ? 1 : 0);
    const x = tileX * TILE_SIZE + w / 2;
    const y = tileY * TILE_SIZE + h / 2;
    const tx = clamp(Math.floor(x / TILE_SIZE), 0, level.width - 1);
    const ty = clamp(Math.floor(y / TILE_SIZE), 0, level.height - 1);
    const sectorId = level.sectorMap[ty * level.width + tx] ?? 1;
    const sector = sectors.find((s) => s.id === sectorId);

    const defaultProd: UnitKind =
      b.producing ?? (b.kind === 'vehicle_factory' ? 'light_tank' : 'grunt');

    const rallyOffsetX = b.team === 'red' ? -TILE_SIZE * 2.5 : TILE_SIZE * 2.5;

    return {
      id: b.id || genId('bld'),
      kind: b.kind,
      x,
      y,
      tileX,
      tileY,
      w,
      h,
      sectorId,
      team: b.kind === 'fort' ? b.team : sector ? sector.team : b.team,
      citadelTier: fort ? 1 : undefined,
      hp: fort ? citadels[1].hp : st.hp,
      maxHp: fort ? citadels[1].hp : st.hp,
      producing: defaultProd,
      queue: [],
      construction: 0,
      productionProgress: 0,
      rallyX: clamp(x + rallyOffsetX, TILE_SIZE, (level.width - 1) * TILE_SIZE),
      rallyY: clamp(y + TILE_SIZE * 1.4, TILE_SIZE, (level.height - 1) * TILE_SIZE),
      turretAngle: b.team === 'red' ? Math.PI : 0,
      cooldown: 0,
    };
  });

  const units: UnitEntity[] = level.units.map((u) => {
    const st = UNIT_STATS[u.kind];
    const x = (u.tileX + 0.5) * TILE_SIZE;
    const y = (u.tileY + 0.5) * TILE_SIZE;
    return {
      id: u.id || genId('unit'),
      kind: u.kind,
      team: u.team,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: u.team === 'red' ? Math.PI : 0,
      turretAngle: u.team === 'red' ? Math.PI : 0,
      hp: st.hp,
      maxHp: st.hp,
      driverHp: u.team === 'neutral' ? 0 : st.driverHp,
      maxDriverHp: st.driverHp,
      targetX: null,
      targetY: null,
      path: [],
      targetEntityId: null,
      hijackTargetId: null,
      attackMove: false,
      cooldown: 0,
      idleTime: 0,
      idleActivity: 'none',
      recoil: 0,
      selected: false,
      bubbleText: null,
      bubbleTimer: 0,
    };
  });

  const barrels = level.barrels.map((br) => ({
    id: br.id || genId('brl'),
    x: (br.tileX + 0.5) * TILE_SIZE,
    y: (br.tileY + 0.5) * TILE_SIZE,
    kind: br.kind,
    hp: br.kind === 'deadfall' ? 120 : 35,
    exploded: false,
  }));

  const ids = new Set([...units, ...barrels, ...buildings].map((entity) => entity.id));
  while (ids.has(`unit_${nextEntityId}`)) nextEntityId++;
  const weather = new BattleWeather(
    regionFor(level),
    weatherSeed,
    level.width * WORLD_UNITS_PER_TILE,
    level.height * WORLD_UNITS_PER_TILE,
  );

  const sim: GameSimulation = {
    weather,
    events: createBattleEvents(level),
    fire: createFireState(),
    level: {
      ...level,
      tiles: [...level.tiles],
      villagePlots: { ...level.villagePlots },
      aiDifficulty: normalizeDifficulty(level.aiDifficulty),
    },
    bridgeSites: [],
    bridgeAxes: new Map(level.bridgeDirections),
    bridgeVersion: 0,
    gold: 180,
    redGold: 180,
    cleared: [],
    boarded: new Set(),
    residents: [],
    villageSites: new Map(),
    villageGrowth: new Map(),
    villageRevision: 0,
    nextSpeechAt: 0,
    recentSpeech: [],
    deadfalls: new Set(
      level.barrels
        .filter((br) => br.kind === 'deadfall')
        .map((br) => br.tileY * level.width + br.tileX),
    ),
    tileSize: TILE_SIZE,
    sectors,
    buildings,
    units,
    barrels,
    projectiles: [],
    particles: [],
    radioLog: [
      {
        id: 'init_1',
        speaker: 'Marshal Iona',
        text: level.briefing,
        tone: 'info',
        timestamp: 0,
      },
    ],
    stats: {
      elapsedTime: 0,
      blueUnitsBuilt: 0,
      redUnitsBuilt: 0,
      vehiclesHijacked: 0,
      sectorsCaptured: 0,
      enemyUnitsDestroyed: 0,
    },
    winner: null,
    aiTimer: DIFFICULTIES[normalizeDifficulty(level.aiDifficulty)].opening,
    aiWaveTimer: DIFFICULTIES[normalizeDifficulty(level.aiDifficulty)].firstWave,
    nextEntityId,
  };

  populateVillages(sim);
  return sim;
}
