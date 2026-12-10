// Unit stats, building costs and the scales used to convert tiles to world coordinates.

import { Biome, BuildingKind, UnitKind, UnitStats } from './types';
import { citadels } from './citadel';

export const DAY_SECONDS = 360;
export const TILE_SIZE = 48;
export const WORLD_UNITS_PER_TILE = 2;
export const BRIDGE_LANE_HALF_TILES = 0.2;
export const HIJACK_RANGE = 34;
export const ORDER_COLORS = { move: '#ffc44d', attack: '#ff454b' };

export function orderMarkerScale(kind: UnitKind) {
  return UNIT_STATS[kind].isVehicle ? 1 : 0.5;
}

export const UNIT_STATS: Record<UnitKind, UnitStats> = {
  grunt: {
    kind: 'grunt',
    name: 'Vanguard Knight',
    shortName: 'Vanguard',
    description: 'Swift sword-and-shield knights for capturing shrines.',
    isVehicle: false,
    hp: 95,
    driverHp: 0,
    speed: 27,
    range: 1,
    fireRate: 2.2,
    damage: 9,
    driverDamage: 4,
    splash: 0,
    buildTime: 9,
    projectile: null,
    radius: 4,
    sight: 230,
  },

  tough: {
    kind: 'tough',
    name: 'Bombardiers',
    shortName: 'Bombardier',
    description: 'Plate-armored poleaxe troops who hurl firepots at siege engines and walls.',
    isVehicle: false,
    hp: 120,
    driverHp: 0,
    speed: 22,
    range: 78,
    fireRate: 0.75,
    damage: 36,
    driverDamage: 6,
    splash: 26,
    buildTime: 13,
    projectile: 'firepot',
    radius: 4,
    sight: 240,
  },

  pyro: {
    kind: 'pyro',
    name: 'Pyromancers',
    shortName: 'Pyro',
    description: 'Torch-bearing mages who set enemy infantry ablaze at close range.',
    isVehicle: false,
    hp: 115,
    driverHp: 0,
    speed: 25,
    range: 55,
    fireRate: 4.5,
    damage: 11,
    driverDamage: 5,
    splash: 22,
    buildTime: 12,
    projectile: 'flame',
    radius: 4,
    sight: 210,
  },

  sniper: {
    kind: 'sniper',
    name: 'Marksmen',
    shortName: 'Marksman',
    description: 'Hooded longbowmen who pick off siege crews from afar.',
    isVehicle: false,
    hp: 85,
    driverHp: 0,
    speed: 24,
    range: 132,
    fireRate: 0.85,
    damage: 18,
    driverDamage: 38,
    splash: 0,
    buildTime: 15,
    projectile: 'sniper',
    radius: 4,
    sight: 300,
  },

  laser: {
    kind: 'laser',
    name: 'Arcanists',
    shortName: 'Arcanist',
    description: 'Crystal-staff mages who cast rapid arcane bolts.',
    isVehicle: false,
    hp: 130,
    driverHp: 0,
    speed: 26,
    range: 92,
    fireRate: 2.8,
    damage: 15,
    driverDamage: 7,
    splash: 0,
    buildTime: 17,
    projectile: 'laser',
    radius: 4,
    sight: 260,
  },

  priest: {
    kind: 'priest',
    name: 'Dawn Priest',
    shortName: 'Priest',
    description: 'Restores health to nearby allies and fires a bolt of light.',
    isVehicle: false,
    hp: 130,
    driverHp: 0,
    speed: 26,
    range: 84,
    fireRate: 2.8,
    damage: 15,
    driverDamage: 7,
    splash: 0,
    buildTime: 17,
    projectile: 'laser',
    radius: 4,
    sight: 260,
  },

  jeep: {
    kind: 'jeep',
    name: 'Outrider Cart',
    shortName: 'Outrider',
    description: 'A swift scouting cart armed with a light crossbow.',
    isVehicle: true,
    hp: 155,
    driverHp: 45,
    speed: 46,
    range: 88,
    fireRate: 3.8,
    damage: 12,
    driverDamage: 5,
    splash: 0,
    buildTime: 12,
    projectile: 'bullet',
    radius: 17,
    sight: 280,
  },

  light_tank: {
    kind: 'light_tank',
    name: 'Ironclad Ballista',
    shortName: 'Ironclad',
    description: 'A nimble bolt-thrower protected by angled wooden mantlets.',
    isVehicle: true,
    hp: 260,
    driverHp: 65,
    speed: 31,
    range: 106,
    fireRate: 0.95,
    damage: 35,
    driverDamage: 5,
    splash: 22,
    buildTime: 18,
    projectile: 'shell',
    radius: 19,
    sight: 270,
  },

  med_tank: {
    kind: 'med_tank',
    name: 'Siege Onager',
    shortName: 'Onager',
    description: 'A stone-throwing siege cart with a single sweeping arm.',
    isVehicle: true,
    hp: 390,
    driverHp: 80,
    speed: 25,
    range: 120,
    fireRate: 0.78,
    damage: 56,
    driverDamage: 6,
    splash: 28,
    buildTime: 25,
    projectile: 'shell',
    radius: 21,
    sight: 285,
  },

  heavy_tank: {
    kind: 'heavy_tank',
    name: 'Colossus Siege Wagon',
    shortName: 'Colossus',
    description: 'A heavily armored war wagon with twin ballistae.',
    isVehicle: true,
    hp: 580,
    driverHp: 95,
    speed: 19,
    range: 136,
    fireRate: 0.62,
    damage: 82,
    driverDamage: 8,
    splash: 34,
    buildTime: 34,
    projectile: 'shell',
    radius: 23,
    sight: 300,
  },

  mml: {
    kind: 'mml',
    name: 'Skyfire Trebuchet',
    shortName: 'Skyfire',
    description: 'A counterweight trebuchet built for long-range bombardment.',
    isVehicle: true,
    hp: 230,
    driverHp: 55,
    speed: 22,
    range: 156,
    fireRate: 0.45,
    damage: 80,
    driverDamage: 7,
    splash: 48,
    buildTime: 30,
    projectile: 'rocket',
    radius: 20,
    sight: 330,
  },
};

export const VEHICLE_KINDS: UnitKind[] = ['jeep', 'light_tank', 'med_tank', 'heavy_tank', 'mml'];

export const BUILDING_STATS: Record<
  BuildingKind,
  { name: string; hp: number; wTiles: number; hTiles: number }
> = {
  fort: { name: 'Citadel HQ', hp: citadels[1].hp, wTiles: 3, hTiles: 3 },
  robot_factory: { name: 'Barracks Forge', hp: 720, wTiles: 3, hTiles: 2 },
  vehicle_factory: { name: 'Siege Foundry', hp: 850, wTiles: 3, hTiles: 2 },
  mage_tower: { name: 'Mage Spire', hp: 570, wTiles: 2, hTiles: 2 },
  temple: { name: 'Dawn Chapel', hp: 650, wTiles: 2, hTiles: 2 },
  turret: { name: 'Rune Turret', hp: 340, wTiles: 1, hTiles: 1 },
};

export const BUILDING_DAMAGE_MULTIPLIER = 0.4;

export const BIOME_THEMES: Record<
  Biome,
  {
    name: string;
    groundBase: string;
    groundAlt: string;
    groundAccent: string;
    road: string;
    roadBorder: string;
    roadLine: string;
    water: string;
    waterDeep: string;
    waterFoam: string;
    shore: string;
    bridge: string;
    bridgeRail: string;
    rock: string;
    rockSide: string;
    rockHighlight: string;
  }
> = {
  desert: {
    name: 'Emerald Glade',
    groundBase: '#4E874B',
    groundAlt: '#467B44',
    groundAccent: '#5E9B58',
    road: '#8B7B65',
    roadBorder: '#695B48',
    roadLine: '#B8A68C',
    water: '#1D749E',
    waterDeep: '#135578',
    waterFoam: '#67E8F9',
    shore: '#A6906A',
    bridge: '#948673',
    bridgeRail: '#C4B59E',
    rock: '#5D6675',
    rockSide: '#3A4250',
    rockHighlight: '#838FA3',
  },

  volcanic: {
    name: 'Ember Caldera',
    groundBase: '#4D3B42',
    groundAlt: '#433339',
    groundAccent: '#61484F',
    road: '#362D35',
    roadBorder: '#57464F',
    roadLine: '#9E6E52',
    water: '#EA580C',
    waterDeep: '#9A3412',
    waterFoam: '#FDE047',
    shore: '#2E2226',
    bridge: '#57534E',
    bridgeRail: '#A8A29E',
    rock: '#352B31',
    rockSide: '#1F181C',
    rockHighlight: '#6B525A',
  },

  arctic: {
    name: 'Frostspire',
    groundBase: '#9EC0D9',
    groundAlt: '#90B3CE',
    groundAccent: '#BED9ED',
    road: '#61748F',
    roadBorder: '#47576E',
    roadLine: '#A5B9D1',
    water: '#1E5B8F',
    waterDeep: '#133E66',
    waterFoam: '#93C5FD',
    shore: '#CBD5E1',
    bridge: '#64748B',
    bridgeRail: '#CBD5E1',
    rock: '#4E637A',
    rockSide: '#314254',
    rockHighlight: '#8FA8C2',
  },

  industrial: {
    name: 'Aether Citadel',
    groundBase: '#3A4863',
    groundAlt: '#334059',
    groundAccent: '#48597A',
    road: '#262F42',
    roadBorder: '#786238',
    roadLine: '#D4A853',
    water: '#0E7490',
    waterDeep: '#164E63',
    waterFoam: '#22D3EE',
    shore: '#475569',
    bridge: '#525B70',
    bridgeRail: '#D4A853',
    rock: '#242B3D',
    rockSide: '#151A26',
    rockHighlight: '#4C5A7A',
  },
};

export const RADIO_LINES = {
  move: [
    'My boots voted against this.',
    'Short legs. Great enthusiasm.',
    'Mind the soup in my pack.',
    'I call the downhill bit.',
    'Left foot. Other left foot.',
    'I knew we should have brought the cart.',
  ],
  drive: [
    'Mind the axles.',
    'Everyone still aboard?',
    'That rattle is standard.',
    'Mind the paintwork.',
    'Who packed the spare wheel?',
  ],
  attack: [
    'Dibs on the shiny bits.',
    'Right. Look expensive.',
    'Someone wind the brass one.',
    'I polished this for a reason.',
    'Try the large red button.',
  ],
  capture: [
    'Flag duty? I did the ironing.',
    'I brought a spare flag.',
    'Plant it straight this time.',
    'Who packed the pole upside down?',
  ],
  board: [
    'Is the brake set?',
    'I can steer. In theory.',
    'Does this come in blue?',
    'That looks easier than walking.',
  ],
  hijack: [
    'Empty siege engine claimed!',
    'Stealing this beauty!',
    'Driver is out — ours now!',
    'Nice upgrade, Commander!',
  ],
  driverKilled: ['Crew hit! The siege engine is open!', 'Cab cleared — send troops to hijack!'],

  idleBubbles: {
    smoke: [
      'Steam leak? No, tea.',
      'That cloud looks like my foreman.',
      'Boiler says five more minutes.',
    ],
    drink: [
      'Who brewed this in a helmet?',
      'Tastes faintly of gears.',
      'Finally. Tea at operating temperature.',
    ],
    fish: [
      'It stole my spanner.',
      'I think that fish outranks me.',
      'Shh. The trout is negotiating.',
    ],
    cards: [
      'Four kings? We only have one.',
      'The kettle owes me six.',
      'Your sleeve just shuffled.',
    ],
  },
};
