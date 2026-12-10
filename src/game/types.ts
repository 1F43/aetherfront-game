// Shared data for the map, the armies and a battle in progress.

export type Team = 'blue' | 'red' | 'neutral';

export type Biome = 'desert' | 'volcanic' | 'arctic' | 'industrial';

export type TileType =
  'ground' | 'road' | 'lane' | 'water' | 'bridge' | 'rock' | 'forest' | 'village' | 'landmark';
export type Landform = 'cave' | 'arch' | 'spires';
export type BridgeStyle = 'stone' | 'plank' | 'trestle';

export interface VillagePlot {
  kind:
    | 'cottage'
    | 'farmhouse'
    | 'hall'
    | 'chapel'
    | 'workshop'
    | 'bakehouse'
    | 'mill'
    | 'granary'
    | 'market'
    | 'well'
    | 'landmark';
  facing: number;
  wingTile?: number;
  waterwheelFacing?: number;
}

export interface VillageBed {
  crop: 'flowers' | 'greens' | 'grain' | 'fallow';
  across: boolean;
}

export type UnitKind =
  | 'priest'
  | 'grunt'
  | 'tough'
  | 'pyro'
  | 'sniper'
  | 'laser'
  | 'jeep'
  | 'light_tank'
  | 'med_tank'
  | 'heavy_tank'
  | 'mml';

export type BuildingKind =
  'fort' | 'robot_factory' | 'vehicle_factory' | 'turret' | 'mage_tower' | 'temple';

export type ProjectileKind =
  'bullet' | 'laser' | 'rocket' | 'shell' | 'flame' | 'sniper' | 'firepot';

export type IdleActivity = 'none' | 'smoke' | 'drink' | 'fish' | 'cards';

export type AiDifficulty = 'practice' | 'easy' | 'normal' | 'hard' | 'ruthless';

export interface UnitStats {
  kind: UnitKind;
  name: string;
  shortName: string;
  description: string;
  isVehicle: boolean;
  hp: number;
  driverHp: number;
  speed: number; // px/sec
  range: number; // px
  fireRate: number; // shots per sec
  damage: number;
  driverDamage: number;
  splash: number; // px radius
  buildTime: number; // base seconds
  projectile: ProjectileKind | null;
  radius: number;
  sight: number;
}

export interface SectorDefinition {
  id: number;
  name: string;
  flagTileX: number;
  flagTileY: number;
  initialTeam: Team;
}

export interface BuildingPlacement {
  id: string;
  kind: BuildingKind;
  tileX: number;
  tileY: number;
  team: Team;
  producing?: UnitKind;
}

export interface UnitPlacement {
  id: string;
  kind: UnitKind;
  tileX: number;
  tileY: number;
  team: Team;
}

export interface BarrelPlacement {
  kind?: 'deadfall';
  id: string;
  tileX: number;
  tileY: number;
}

export interface LevelData {
  id: string;
  name: string;
  subtitle: string;
  biome: Biome;
  region?: 'forest' | 'winter' | 'lava' | 'desert' | 'falls' | 'mountains';
  landscapeSeed?: number;
  landmarks?: { cell: number; kind: Landform; facing: number; seed: number }[];
  elevations?: number[];
  bridgeDirections?: [number, boolean][];
  bridgeStyles?: Record<number, BridgeStyle>;
  headwaterCells?: number[];
  riverPaths?: number[][];
  orchardCells?: number[];
  waterfalls?: { x: number; y: number; dx: number; dy: number; height: number }[];
  width: number; // in tiles
  height: number; // in tiles
  tiles: TileType[]; // length = width * height
  villagePlots?: Record<number, VillagePlot>;
  villageLanes?: Record<number, number>;
  villageYards?: number[];
  villageBeds?: Record<number, VillageBed>;
  sectorMap: number[]; // Sector ID for each tile.
  sectors: SectorDefinition[];
  buildings: BuildingPlacement[];
  units: UnitPlacement[];
  barrels: BarrelPlacement[];
  aiDifficulty: AiDifficulty;
  briefing: string;
  isCustom?: boolean;
  updatedAt?: number;
}

export interface SectorState {
  id: number;
  name: string;
  flagX: number;
  flagY: number;
  team: Team;
  captureTeam: Team | null;
  captureProgress: number; // 0..1
  contested: boolean;
}

export interface BuildingEntity {
  id: string;
  kind: BuildingKind;
  x: number;
  y: number;
  tileX: number;
  tileY: number;
  w: number;
  h: number;
  sectorId: number;
  team: Team;
  hp: number;
  maxHp: number;
  producing: UnitKind;
  queue: UnitKind[];
  construction: number;
  upgraded?: boolean;
  citadelTier?: import('./citadel').CitadelTier;
  productionProgress: number; // 0..1
  rallyX: number;
  rallyY: number;
  turretAngle: number;
  cooldown: number;
}

export interface UnitEntity {
  id: string;
  kind: UnitKind;
  team: Team; // 'neutral' when vehicle has no driver
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  turretAngle: number;
  hp: number;
  maxHp: number;
  driverHp: number;
  maxDriverHp: number;
  targetX: number | null;
  targetY: number | null;
  path: Array<{ x: number; y: number }>;
  targetEntityId: string | null;
  attackFriendlyBuilding?: boolean;
  lastChaseAt?: number;
  hijackTargetId: string | null;
  attackMove: boolean;
  holdPosition?: boolean;
  cooldown: number;
  idleTime: number;
  idleActivity: IdleActivity;
  recoil: number;
  selected: boolean;
  bubbleText: string | null;
  bubbleTimer: number;
}

export interface BarrelEntity {
  terrainTile?: number;
  kind?: 'deadfall';
  id: string;
  x: number;
  y: number;
  hp: number;
  exploded: boolean;
}

export interface ProjectileEntity {
  id: string;
  kind: ProjectileKind;
  team: Team;
  friendlyBuildingId?: string;
  residentTargetId?: string;
  launchHeight: number;
  dawn: boolean;
  x: number;
  y: number;
  startX: number;
  startY: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  damage: number;
  driverDamage: number;
  splash: number;
  life: number;
  maxLife: number;
}

export interface ParticleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  radiusGrowth?: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind:
    | 'spark'
    | 'smoke'
    | 'explosion'
    | 'scorch'
    | 'ring'
    | 'slash'
    | 'sigil'
    | 'ribbon'
    | 'ember'
    | 'dawnray'
    | 'water';
  angle?: number;
  reach?: number;
}

export interface RadioMessage {
  id: string;
  speaker: string;
  text: string;
  tone: 'info' | 'alert' | 'victory' | 'cheeky';
  timestamp: number;
}

export interface GameStats {
  elapsedTime: number;
  blueUnitsBuilt: number;
  redUnitsBuilt: number;
  vehiclesHijacked: number;
  sectorsCaptured: number;
  enemyUnitsDestroyed: number;
}

export interface Resident {
  id: string;
  home: number;
  village: number;
  sector: number;
  facing: number;
  variant: number;
  hp: number;
  returnsAt: number;
  diedAt: number;
  x: number;
  y: number;
  angle: number;
  activity: 'walk' | 'work' | 'rest' | 'douse';
  firefighting?: import('./firefighting').FireResponse;
}

export interface VillageSite {
  home: number;
  village: number;
  cells: number[];
  phase: 'standing' | 'ruin' | 'building';
  due: number;
  burned?: boolean;
}

export interface GameSimulation {
  weather: import('./weather').BattleWeather;
  events: ReturnType<typeof import('./battleEvents').createBattleEvents>;
  fire: import('./fireState').FireState;
  bridgeSites: import('./bridges').BridgeSite[];
  bridgeAxes: Map<number, boolean>;
  bridgeVersion: number;
  gold: number;
  redGold: number;
  residents: Resident[];
  villageSites: Map<number, VillageSite>;
  villageGrowth: Map<number, { next: number; added: number }>;
  villageRevision: number;
  cleared: { index: number; tile: TileType }[];
  boarded: Set<string>;
  deadfalls: Set<number>;
  nextSpeechAt: number;
  recentSpeech: string[];
  level: LevelData;
  tileSize: number;
  sectors: SectorState[];
  buildings: BuildingEntity[];
  units: UnitEntity[];
  barrels: BarrelEntity[];
  projectiles: ProjectileEntity[];
  particles: ParticleEntity[];
  radioLog: RadioMessage[];
  stats: GameStats;
  winner: Team | null;
  aiTimer: number;
  aiWaveTimer: number;
  nextEntityId: number;
}
