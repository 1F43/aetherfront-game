// Shape the terrain mesh and sample its height, soil and ground cover.

import * as THREE from 'three';
import { regionFor } from '../generateRealm';
import { BUILDING_STATS } from '../constants';
import type { LevelData } from '../types';
import { grassStand, meadowPalettes, woodlandEdges } from './meadow';
import { paintedGround } from './paintedGround';
import { villageGardens } from './villageGardens';
import { riverCoordinates } from './riverCoordinates';
import { buildRiver, riverLevel } from './river';
import { cascadeGround, cascadeProfiles, cascadeWidth, streamBend } from './cascadeProfile';
import { loadFlowTextures } from './flowTextures';
import { buildCascade } from './cascade';
import { createElevation } from './elevation';
import { cliffContours, splitCliffTriangles } from './cliffContours';
import { roadSurface, soilNoise } from './roadSurface';
import type { GroundConditions } from './groundConditions';

const U = 2;
const smooth = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
const atlasMargin = 28;
export const meadowMargin = 24;

const borderBands = [
  { atlasWidth: 12, scale: 1 },
  { atlasWidth: 8, scale: 3 },
  { atlasWidth: 4, scale: 10 },
  { atlasWidth: Infinity, scale: 48 },
];

// Spend the same mesh and texture budget on progressively wider strips in the distance.
function terrainAxis(value: number, extent: number, target: 'atlas' | 'world') {
  if (value >= 0 && value <= extent) return value;
  let remaining = Math.max(-value, value - extent),
    mapped = 0;

  for (const { atlasWidth, scale } of borderBands) {
    const span = Math.min(remaining, target === 'world' ? atlasWidth : atlasWidth * scale);
    mapped += target === 'world' ? span * scale : span / scale;
    remaining -= span;
    if (remaining === 0) break;
  }

  return value < 0 ? -mapped : extent + mapped;
}

const palettes = {
  forest: ['#596943', '#939657', '#ac9b70', '#756b51'],
  winter: ['#a4bfce', '#f0f3ec', '#a0b1b3', '#718291'],
  lava: ['#333444', '#737586', '#505063', '#424454'],
  desert: ['#b3814c', '#ebca86', '#b8a16d', '#98745b'],
  falls: ['#244a3b', '#7b9657', '#7a9877', '#586f67'],
  mountains: ['#45574f', '#8c9371', '#9a967d', '#656e72'],
};

const currents = {
  forest: [
    [0.045, 0.25, 0.24],
    [0.012, 0.095, 0.125],
    [0.6, 0.81, 0.86],
  ],
  winter: [
    [0.09, 0.35, 0.49],
    [0.013, 0.075, 0.153],
    [0.62, 0.87, 0.96],
  ],
  lava: [
    [1.45, 0.135, 0.009],
    [0.53, 0.018, 0.025],
    [1.8, 0.77, 0.09],
  ],
  desert: [
    [0.049, 0.38, 0.31],
    [0.01, 0.125, 0.14],
    [0.47, 0.72, 0.57],
  ],
  falls: [
    [0.066, 0.36, 0.38],
    [0.017, 0.15, 0.19],
    [0.63, 0.9, 0.88],
  ],
  mountains: [
    [0.074, 0.28, 0.27],
    [0.019, 0.086, 0.109],
    [0.46, 0.69, 0.68],
  ],
};

const geology = {
  forest: { height: 1.65, shelf: 2.2, crest: 0.16 },
  winter: { height: 3.6, shelf: 3.1, crest: 0.48 },
  lava: { height: 4.1, shelf: 3.9, crest: 0.55 },
  desert: { height: 3.0, shelf: 2.7, crest: 0.09 },
  falls: { height: 5.1, shelf: 3.0, crest: 0.45 },
  mountains: { height: 4.9, shelf: 2.4, crest: 0.82 },
};

// Signed distance in tiles, positive inside the selected terrain.
function tileDistances(level: LevelData, inside: (tile: LevelData['tiles'][number]) => boolean) {
  const { width, tiles } = level;
  const distance = new Float32Array(tiles.length).fill(32);

  function visit(i: number, neighbor: number, step: number) {
    const same = inside(tiles[i]) === inside(tiles[neighbor]);
    distance[i] = Math.min(distance[i], same ? distance[neighbor] + step : step / 2);
  }

  for (const dir of [1, -1]) {
    for (let n = 0; n < tiles.length; n++) {
      const i = dir === 1 ? n : tiles.length - 1 - n;
      const back = i - dir * width;
      const col = i % width;
      if (col - dir >= 0 && col - dir < width) {
        visit(i, i - dir, 1);
        if (back >= 0 && back < tiles.length) visit(i, back - dir, Math.SQRT2);
      }

      if (back >= 0 && back < tiles.length) {
        visit(i, back, 1);
        if (col + dir >= 0 && col + dir < width) visit(i, back + dir, Math.SQRT2);
      }
    }
  }

  return distance.map((d, i) => (inside(tiles[i]) ? d : -d));
}

export function buildLandSurface(
  level: LevelData,
  anisotropy: number,
  manager: THREE.LoadingManager,
  renderer: THREE.WebGLRenderer,
  conditions: GroundConditions,
) {
  const group = new THREE.Group();
  const elevation = createElevation(level, U);
  const seed = (level.landscapeSeed ?? 59) % 983;
  const { width, height, tiles } = level;

  function horizonDrop(x: number, z: number) {
    const rim = Math.max(-x, x - width * U, -z, z - height * U);
    if (rim <= 0) return 0;
    const dx = x - width * U * 0.5,
      dz = z - height * U * 0.5;
    const squared = dx * dx + dz * dz;

    return (smooth(rim, 0, 65) * squared) / (Math.sqrt(520 * 520 + squared) + 520);
  }

  const region = regionFor(level);
  const formation = geology[region];
  const samplesPerTile = width <= 64 ? 4 : 3;
  const routes = roadSurface(level);
  const vegetated = region === 'mountains' || region === 'forest' || region === 'falls';
  const [low, high, shore, cliff] = palettes[region].map((c) => new THREE.Color(c));
  const yards = new Float32Array(tiles.length);
  const shadeField = yards.slice();
  for (const id of level.villageYards ?? []) yards[id] = 0.75;

  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] === 'village') yards[i] = 1;
    shadeField[i] = tiles[i] === 'forest' ? 1 : tiles[i] === 'village' ? 0.67 : 0;
  }

  const bedrock = tileDistances(level, (tile) => tile === 'rock');
  const outcrops = new Map<number, { x: number; z: number }>();

  for (const { cell } of level.landmarks ?? []) {
    const center = { x: ((cell % width) + 1) * U, z: (Math.floor(cell / width) + 1) * U };
    for (let dz = -1; dz <= 2; dz++)
      for (let dx = -1; dx <= 2; dx++) outcrops.set(cell + dz * width + dx, center);
  }

  const foundations = new Set<number>();

  for (const b of level.buildings) {
    const { wTiles, hTiles } = BUILDING_STATS[b.kind];
    for (let j = 0; j < hTiles; j++)
      for (let i = 0; i < wTiles; i++) foundations.add((b.tileY + j) * width + b.tileX + i);
  }

  const snowSpace =
    region === 'winter'
      ? Float32Array.from(tiles, (t, i) =>
          Number(!foundations.has(i) && (t === 'ground' || t === 'rock' || t === 'forest')),
        )
      : null;

  const water = tileDistances(level, (tile) => tile === 'water' || tile === 'bridge');
  const banks = water.map((center, index) => {
    const col = index % width,
      row = Math.floor(index / width);
    let total = 0;

    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = THREE.MathUtils.clamp(col + dx, 0, width - 1);
        const z = THREE.MathUtils.clamp(row + dz, 0, height - 1);
        total += water[z * width + x] * (dx ? 1 : 2) * (dz ? 1 : 2);
      }

    return Math.sign(center) * Math.max(0.24, (Math.sign(center) * total) / 16);
  });

  function sample(field: Float32Array, x: number, z: number) {
    const px = THREE.MathUtils.clamp(x / U - 0.5, 0, width - 1);
    const pz = THREE.MathUtils.clamp(z / U - 0.5, 0, height - 1);
    const ix = Math.floor(px);
    const iz = Math.floor(pz);
    const jx = Math.min(width - 1, ix + 1);
    const jz = Math.min(height - 1, iz + 1);

    return lerp(
      lerp(field[iz * width + ix], field[iz * width + jx], px - ix),
      lerp(field[jz * width + ix], field[jz * width + jx], px - ix),
      pz - iz,
    );
  }

  function riverBendBeyondMap(distance: number, phase: number) {
    if (distance <= 0) return 0;
    return (
      smooth(distance, 0, 30) *
      (6 * Math.sin(distance * 0.063 + phase) + 3 * Math.sin(distance * 0.14))
    );
  }

  function bankDistance(x: number, z: number) {
    const bendX = 0.38 * Math.sin(z * 0.32 + seed) + 0.12 * Math.cos(z * 0.84 - x * 0.23);
    const bendZ = 0.33 * Math.cos(x * 0.36 - seed) + 0.11 * Math.sin(x * 0.77 + z * 0.19);
    const beyondX = Math.max(-x, x - width * U, 0);
    const beyondZ = Math.max(-z, z - height * U, 0);

    const distance =
      U *
      sample(
        banks,
        x + bendX + riverBendBeyondMap(beyondZ, seed),
        z + bendZ + riverBendBeyondMap(beyondX, seed + 2),
      );

    if (Math.abs(distance) >= 2.4) return distance;
    const cove = soilNoise(x / 3.9, z / 3.9, seed + 187) - 0.5;
    const notch = soilNoise(x / 1.27, z / 1.27, seed + 593) - 0.5;
    return distance + (1 - smooth(Math.abs(distance), 0.3, 2.4)) * (0.93 * cove + 0.33 * notch);
  }

  const mass = (x: number, z: number) => {
    const rim = Math.max(-x, x - width * U, -z, z - height * U, 0);
    const strike = x * 0.81 + z * 0.59,
      dip = z * 0.81 - x * 0.59;
    const joint = soilNoise(strike / 3.7, dip / 2.3, seed);
    const reach = soilNoise(strike / 6, dip / 8, seed + 71);
    const inner =
      U * sample(bedrock, x + (reach - 0.5) * 1.45, z + (joint - 0.5) * 0.83) - rim * 0.8;
    const outer = Math.min(rim - 5, (reach - 0.47) * 18 + (joint - 0.5) * 2.4);
    const edge = Math.max(inner, outer) + (joint - 0.5) * 1.4;

    return edge * (0.58 + 0.96 * joint) + Math.max(0, edge) * (reach * 1.42 - 0.48);
  };

  const openWater = region !== 'lava' && region !== 'winter';

  function bankDeposit(x: number, z: number, rock = mass(x, z)) {
    const deposits =
      0.75 * soilNoise(x / 7.3, z / 7.3, seed + 291) +
      0.25 * soilNoise(x / 2.1, z / 2.1, seed + 43);
    const ledge = smooth(rock, -1.4, 0.45);
    if (!openWater) return smooth(deposits, 0.47, 0.68) * (1 - smooth(rock, -2, -0.1));
    const fine = smooth(deposits + (region === 'desert' ? 0.12 : 0), 0.47, 0.65) * (1 - ledge);
    const coarse = Math.max(1 - smooth(deposits, 0.31, 0.46), ledge);

    return fine - coarse;
  }

  const sandCover = (x: number, z: number, rock?: number) => Math.max(0, bankDeposit(x, z, rock));

  function bareBankWidth(x: number, z: number) {
    const deposit = bankDeposit(x, z);
    return openWater ? 0.1 + Math.max(0, 2.95 * deposit, -1.83 * deposit) : 0.46 + 0.84 * deposit;
  }

  function hillsideSoil(x: number, z: number) {
    if (!vegetated) return 0;
    const pocket = soilNoise((x + 0.4 * z) / 11, (z - 0.28 * x) / 9, seed + 319);
    const edge = soilNoise(x / 3.2, z / 4.7, seed + 163);
    return smooth(0.76 * pocket + 0.24 * edge, 0.31, 0.69);
  }

  function exposure(x: number, z: number, r: number, w: number) {
    const tongues = 0.6 * Math.sin(x * 0.51 + z * 0.31 + seed) + 0.37 * Math.cos(z * 0.77 - seed);
    const apron = smooth(r + tongues, -formation.shelf - 0.7, -0.44);
    const protectedGround = Math.max(
      w,
      routes.coverage(x, z),
      sample(yards, x, z),
      sample(shadeField, x, z),
    );

    return Math.max(smooth(r, -0.64, 0.16), apron * (1 - protectedGround));
  }

  function relief(x: number, z: number, bank: number, rock: number) {
    const rim = Math.max(-x, x - width * U, -z, z - height * U, 0);
    const noise = Math.sin(x * 0.13 + seed + Math.cos(z * 0.16)) * Math.cos(z * 0.15 - seed);
    let outer = smooth(rim, 0, 24) * (0.8 + noise * 3.6 + Math.cos(z * 0.21 + x * 0.13) * 1.9);
    if (rim > 12) {
      const ridge = soilNoise((x + 0.35 * z) / 49, z / 36, seed + 823);
      outer = lerp(
        outer,
        (ridge * ridge * 3.8 + 0.3) * (3 + formation.height),
        smooth(rim, 12, 65),
      );
    }

    const strike = x * 0.81 + z * 0.59,
      dip = z * 0.81 - x * 0.59;
    const block = soilNoise(strike / 4.8, dip / 7.6, seed + 19);
    const rib = 1 - Math.abs(2 * soilNoise(strike / 1.9, dip / 6.7, seed + 41) - 0.95);
    const ramp = (from: number, to: number) => smooth(rock, from, to);
    const [foot, lip, stepFoot, stepLip] = cliffContours;
    const toe = ramp(-1.52, foot) * (0.07 + 0.16 * rib);
    const bench =
      ramp(foot, lip) * (0.13 + 0.67 * block + 0.2 * rib) +
      ramp(lip, stepFoot) * (0.18 * rib - 0.05);
    const crown =
      ramp(stepFoot, stepLip) *
      (0.12 + 0.66 * (1 - block) + 0.18 * rib) *
      (1 - smooth(block, 0.56, 0.83));
    const spine = smooth(rock, stepLip, 5.2) * formation.crest * (0.24 + 0.38 * rib + 0.23 * block);
    const buttress = smooth(rib, 0.6, 0.98) * ramp(-1.33, 0.48) * (0.28 + block * 0.65);
    const soil = hillsideSoil(x, z);
    const ledge = 0.46 * toe + 0.69 * Math.max(bench, buttress) + 0.52 * crown + spine;
    const rounded = smooth(rock, -1.8, 2.9) * (0.65 + 0.35 * block);

    const ridge =
      formation.height *
      lerp(
        lerp(rounded, ledge, 0.22 + 0.32 * formation.crest),
        smooth(rock, -1.3, 3.8) * (0.34 + 0.21 * rib),
        soil * soil * 0.94,
      );

    const road = routes.coverage(x, z);
    const grade = Math.max(smooth(road, 0.015, 0.32), smooth(sample(yards, x, z), 0.16, 0.67));
    const base = elevation(x, z) * (region === 'forest' ? 0.91 : region === 'falls' ? 1.78 : 1.48);
    const wear = routes.wearAt(x, z, 0);
    const sod = vegetated ? (soilNoise(x * 0.68, z * 0.68, seed + 74) - 0.32) * 0.19 : 0;

    let hill =
      base +
      outer +
      ridge * (1 - grade) +
      sod * (1 - wear) * (1 - smooth(rock, -1, 0.5)) * (1 - sample(yards, x, z)) -
      0.095 * wear +
      0.023 * road;

    if (snowSpace) {
      const lee = Math.max(
        sample(shadeField, x - 1.6, z - 0.6),
        smooth(sample(bedrock, x - 2.2, z - 0.8), -0.9, 0.65),
      );
      const pocket = soilNoise((x + 0.38 * z) * 0.12, (z - 0.38 * x) * 0.32, seed + 103);
      const drift = smooth(pocket + 0.24 * lee, 0.43, 0.81);
      const crest = 0.5 + 0.5 * Math.cos((z - 0.38 * x) * 1.85 + 3.1 * pocket);
      const pile = 0.74 * lee * lee + drift * (0.49 + 0.82 * lee + 0.27 * crest);
      hill +=
        (1 - grade) *
        smooth(sample(snowSpace, x, z), 0.62, 0.97) *
        pile *
        (1 - smooth(rock, 0.1, 1.7));
    }

    const deposit = bankDeposit(x, z, rock);
    const sand = Math.max(0, deposit);
    const gravel = Math.max(0, -deposit);
    const shelfWidth = 0.45 + (openWater ? 1.95 : 0.9) * sand + 0.73 * gravel + 0.22 * block;
    const bankSlope =
      bank > 0 ? lerp(0.41, 0.16, sand) - 0.11 * gravel : lerp(0.62, 0.16, sand) - 0.33 * gravel;
    const beach =
      riverLevel -
      bank * bankSlope -
      smooth(bank, shelfWidth, shelfWidth + 1.25) * (1.25 + noise * 0.16);
    const reach = openWater
      ? 0.71 + (2.96 * sand + 1.55 * gravel) * (1 - grade)
      : lerp(0.7, 1.8, sand);
    let surface =
      bank <= -reach ? hill : lerp(hill, Math.max(-2.5, beach), smooth(bank, -reach, -0.12));
    for (const fall of level.waterfalls ?? [])
      surface = cascadeGround(fall, cascadeProfiles[region], x, z, surface);

    return surface - horizonDrop(x, z);
  }

  function groundAt(x: number, z: number) {
    const gx = ((terrainAxis(x, width * U, 'atlas') + atlasMargin) * samplesPerTile) / U;
    const gz = ((terrainAxis(z, height * U, 'atlas') + atlasMargin) * samplesPerTile) / U;
    const col = Math.floor(gx),
      row = Math.floor(gz);

    if (col >= 0 && row >= 0 && col < nx - 1 && row < nz - 1) {
      const triangle = 2 * (row * (nx - 1) + col) + Number(gx - col + gz - row > 1);

      for (let k = groundStarts[triangle]; k < groundStarts[triangle + 1]; k += 3) {
        const a = shoreline.indices[k] * 3;
        const b = shoreline.indices[k + 1] * 3;
        const c = shoreline.indices[k + 2] * 3;
        const bx = pts[b] - pts[a],
          bz = pts[b + 2] - pts[a + 2];
        const cx = pts[c] - pts[a],
          cz = pts[c + 2] - pts[a + 2];
        const det = bx * cz - bz * cx;
        const dx = x - pts[a],
          dz = z - pts[a + 2];
        const s = (dx * cz - dz * cx) / det;
        const t = (dz * bx - dx * bz) / det;
        if (s >= -1e-7 && t >= -1e-7 && s + t <= 1.0000001)
          return pts[a + 1] + s * (pts[b + 1] - pts[a + 1]) + t * (pts[c + 1] - pts[a + 1]);
      }
    }

    return relief(x, z, bankDistance(x, z), mass(x, z));
  }

  const heightAt = (x: number, z: number) => {
    const tx = Math.floor(x / U),
      tz = Math.floor(z / U);
    if (tx >= 0 && tz >= 0 && tx < width && tz < height && tiles[tz * width + tx] === 'bridge')
      return 0.14;

    return groundAt(x, z);
  };

  const gardens = villageGardens(level, conditions);
  const paintLayers = paintedGround(
    level,
    anisotropy,
    manager,
    routes.texture,
    routes.wearTexture,
    gardens.texture,
    conditions,
  );

  const pts: number[] = [];
  const rgb: number[] = [];
  const uv: number[] = [];
  const atlasUV: number[] = [];
  const road: number[] = [];
  const indices: number[] = [];
  const rockDepth: number[] = [];
  const waterIndices: number[] = [];
  const depths: number[] = [];
  const sediment: number[] = [];
  const soil: number[] = [];
  const roadShade: number[] = [];
  const shelter = shadeField.slice();
  for (const id of foundations) shelter[id] = 1;

  const bloom: number[] = [];
  const woodlandEdge = woodlandEdges(level);
  const garden = new Set(level.villageYards);

  function meadowFringe(x: number, z: number) {
    const dx = Math.max(0, -x, x - width * U);
    const dz = Math.max(0, -z, z - height * U);
    if (dx === 0 && dz === 0) return 1;
    const outside = Math.hypot(dx, dz);
    if (outside <= 2.5) return 1;
    if (outside >= meadowMargin) return 0;
    const reach = lerp(10, meadowMargin, soilNoise(x * 0.095 + z * 0.032, z * 0.1, seed + 358));

    return 1 - smooth(outside, 2.5, reach);
  }

  function floweringTurf(x: number, z: number, bank: number) {
    if (!vegetated || bank > -0.5) return 0;
    const inside = x >= 0 && z >= 0 && x < width * U && z < height * U;
    const tile = inside ? Math.floor(z / U) * width + Math.floor(x / U) : -1;
    if (
      foundations.has(tile) ||
      tiles[tile] === 'bridge' ||
      tiles[tile] === 'water' ||
      (tiles[tile] === 'village' && !garden.has(tile))
    )
      return 0;

    const shelter = Math.max(woodlandEdge(x, z), garden.has(tile) ? 0.85 : 0);
    const drift =
      0.79 * soilNoise(x * 0.125 + z * 0.085, z * 0.23, seed + 246) +
      0.21 * soilNoise(x * 0.47, z * 0.51, seed + 514);
    const wild =
      smooth(drift + 0.22 * shelter, 0.64, 0.83) *
      (region === 'falls' ? 0.36 : region === 'mountains' ? 0.78 : 1);

    return garden.has(tile)
      ? Math.max(wild, smooth(drift, 0.34, 0.65) * 0.87)
      : wild * meadowFringe(x, z);
  }

  const atlasWidth = width * U + 2 * atlasMargin;
  const atlasHeight = height * U + 2 * atlasMargin;
  const nx = (atlasWidth * samplesPerTile) / U + 1;
  const nz = (atlasHeight * samplesPerTile) / U + 1;
  const temp = new THREE.Color();
  const meadowInk = vegetated ? meadowPalettes[region].map((hex) => new THREE.Color(hex)) : [];

  function meadowStand(x: number, z: number, bank: number, pigment?: THREE.Color) {
    const cover = sample(shadeField, x, z);
    const field = soilNoise(x * 0.14 + z * 0.037, z * 0.16, seed + 179);
    const edge = 0.16 * (soilNoise(x * 0.63, z * 0.63, seed + 51) - 0.5);
    if (pigment) {
      const drift = field + edge;
      const moist = Math.max(
        1 - smooth(drift, 0.17, 0.32),
        smooth(bank, -6, -4.8) * smooth(drift, 0.58, 0.72),
      );
      const dry =
        (1 - smooth(cover, 0.1, 0.3)) * (1 - smooth(bank, -4.4, -3.2)) * smooth(drift, 0.62, 0.8);
      const shaded = Math.max(
        smooth(cover, 0.32, 0.62) * smooth(field, 0.27, 0.43),
        smooth(bank, -5, -3.4) * (1 - smooth(drift, 0.35, 0.51)),
      );
      pigment
        .copy(meadowInk[grassStand.common])
        .lerp(meadowInk[grassStand.fresh], moist)
        .lerp(meadowInk[grassStand.dry], dry)
        .lerp(meadowInk[grassStand.shaded], shaded);
    }

    if ((cover > 0.47 && field > 0.35) || (bank > -4.2 && field + edge < 0.43))
      return grassStand.shaded;
    if (cover < 0.2 && bank < -3.8 && field + edge > 0.71) return grassStand.dry;
    if (field + edge < 0.24 || (bank > -5.4 && field + edge > 0.65)) return grassStand.fresh;

    return grassStand.common;
  }

  function paint(x: number, z: number, w: number, r: number, temp: THREE.Color, bank: number) {
    const noise =
      0.5 +
      0.25 * Math.sin(x * 0.16 + Math.cos(z * 0.3) + seed) +
      0.16 * Math.sin(z * 0.37 - seed + x * 0.17) +
      0.09 * Math.sin(z * 0.86 + x * 0.61);

    if (vegetated) {
      meadowStand(x, z, bank, temp);
      temp.multiplyScalar(0.97 + 0.06 * noise);
    } else {
      temp.copy(low).lerp(high, noise);
    }

    temp
      .lerp(cliff, smooth(r, -1, 1) * (1 - hillsideSoil(x, z)) * 0.55)
      .lerp(shore, w > 0 ? smooth(w, 0.04, 0.51) * sandCover(x, z, r) : 0);
    const shade =
      sample(shadeField, x - 0.48, z + 0.32) * 0.3 + sample(shadeField, x - 1.05, z + 0.64) * 0.18;
    temp.multiplyScalar(1 - shade * (region === 'falls' ? 1.5 : 1));
  }

  function vertex(x: number, z: number, r: number, bank = bankDistance(x, z)) {
    const w = smooth(bank, -1.5, 0.45),
      y = relief(x, z, bank, r);
    const index = depths.length;
    paint(x, z, w, r, temp, bank);
    pts.push(x, y, z);
    rgb.push(temp.r, temp.g, temp.b);
    uv.push(x * 0.26, -z * 0.26);
    atlasUV.push(
      (terrainAxis(x, width * U, 'atlas') + atlasMargin) / atlasWidth,
      1 - (terrainAxis(z, height * U, 'atlas') + atlasMargin) / atlasHeight,
    );

    const site = outcrops.get(Math.floor(z / U) * width + Math.floor(x / U));
    const apron = site
      ? 1 - smooth(Math.hypot(x - site.x, z - site.z) + 0.2 * Math.sin(3 * x + z), 1.25, 2.55)
      : 0;

    // Channel order matches the shader inputs for yards, rock, shade and bank distance.
    road.push(
      sample(yards, x, z),
      Math.max(apron, exposure(x, z, r, w)),
      Math.max(w, sample(shadeField, x, z)),
      bank,
    );

    soil.push(hillsideSoil(x, z) * (1 - apron));
    roadShade.push(
      0.44 * sample(shelter, x, z) +
        0.14 *
          (sample(shelter, x - 1.1, z) +
            sample(shelter, x + 1.1, z) +
            sample(shelter, x, z - 1.1) +
            sample(shelter, x, z + 1.1)),
    );

    bloom.push(floweringTurf(x, z, bank) * (1 - apron));
    depths.push(bank);
    sediment.push(Math.abs(bank) < 5 ? bankDeposit(x, z, r) : 0);
    return index;
  }

  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = terrainAxis((i * U) / samplesPerTile - atlasMargin, width * U, 'world');
      const z = terrainAxis((j * U) / samplesPerTile - atlasMargin, height * U, 'world');
      const r = mass(x, z);
      rockDepth.push(r);
      const d = vertex(x, z, r);

      if (i && j) {
        const a = d - nx - 1,
          b = d - nx,
          c = d - 1;
        indices.push(a, c, b, b, c, d);
      }
    }

  const mesh = splitCliffTriangles(indices, rockDepth, (a, b, t, contour) =>
    vertex(lerp(pts[a * 3], pts[b * 3], t), lerp(pts[a * 3 + 2], pts[b * 3 + 2], t), contour),
  );
  const shoreline = splitCliffTriangles(
    mesh.indices,
    depths,
    (a, b, t, bank) => {
      const x = lerp(pts[a * 3], pts[b * 3], t);
      const z = lerp(pts[a * 3 + 2], pts[b * 3 + 2], t);
      return vertex(x, z, mass(x, z), bank);
    },
    [-0.65, 0, 0.38, 1.1],
  );

  const groundStarts = mesh.starts.map((offset) => shoreline.starts[offset / 3]);

  for (let i = 0; i < shoreline.indices.length; i += 3) {
    const a = shoreline.indices[i];
    const b = shoreline.indices[i + 1];
    const c = shoreline.indices[i + 2];
    if (Math.max(depths[a], depths[b], depths[c]) > 0) waterIndices.push(a, b, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(atlasUV, 2));
  geo.setAttribute('coverage', new THREE.Float32BufferAttribute(road, 4));
  geo.setAttribute('sediment', new THREE.Float32BufferAttribute(sediment, 1));
  geo.setAttribute('hillSoil', new THREE.Float32BufferAttribute(soil, 1));
  geo.setAttribute('roadShade', new THREE.Float32BufferAttribute(roadShade, 1));
  geo.setAttribute('flowerCover', new THREE.Float32BufferAttribute(bloom, 1));
  geo.setIndex(shoreline.indices);
  geo.computeVertexNormals();

  // Share the terrain attributes and normals. Each patch can be culled independently.
  const patches: THREE.BufferGeometry[] = [];
  const bounds = new THREE.Box3().setFromBufferAttribute(
    geo.getAttribute('position') as THREE.BufferAttribute,
  );
  bounds.min.x = bounds.min.z = -atlasMargin;
  bounds.max.x = width * U + atlasMargin;
  bounds.max.z = height * U + atlasMargin;
  bounds.max.y = Math.max(bounds.max.y, riverLevel) + 2;

  const patchSize = 24;
  const point = new THREE.Vector3();

  for (let row = 0; row < nz - 1; row += patchSize) {
    for (let col = 0; col < nx - 1; col += patchSize) {
      const patch = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(geo.attributes))
        patch.setAttribute(name, attribute);
      const indices: number[] = [];
      const bounds = new THREE.Box3();

      for (let j = row; j < Math.min(row + patchSize, nz - 1); j++) {
        const first = 2 * (j * (nx - 1) + col);
        const end = first + 2 * Math.min(patchSize, nx - 1 - col);
        for (let k = groundStarts[first]; k < groundStarts[end]; k++) {
          const vertex = shoreline.indices[k];
          indices.push(vertex);
          bounds.expandByPoint(point.fromArray(pts, vertex * 3));
        }
      }

      patch.setIndex(indices);
      patch.boundingBox = bounds;
      patch.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
      patches.push(patch);
      const ground = new THREE.Mesh(patch, paintLayers.material);
      ground.castShadow = ground.receiveShadow = true;
      group.add(ground);
    }
  }

  const [shallow, deep, foam] = currents[region].map((rgb) => new THREE.Color().fromArray(rgb));
  const flowTextures = loadFlowTextures(region === 'lava', manager, anisotropy);
  const disposeCrops = gardens.plant(
    group,
    groundAt,
    (x, z) => bankDistance(x, z) < -0.85 && routes.wearAt(x, z, 0) < 0.23,
  );
  const riverUV = riverCoordinates(level);

  const river = buildRiver(
    pts,
    waterIndices,
    [shallow, deep, foam],
    region,
    renderer,
    flowTextures,
    riverUV,
    sediment,
    horizonDrop,
    conditions.weather,
    conditions.rainBand,
  );

  group.add(river.mesh);
  const cascade = buildCascade(
    level,
    geo,
    groundAt,
    { shallow, deep, foam },
    flowTextures,
    riverUV,
    conditions.weather,
    conditions.rainBand,
  );

  if (cascade) group.add(cascade.group);
  return {
    group,
    bounds,
    bankDistance,
    sandCover,
    bankDeposit,
    bareBankWidth,
    roadCover: routes.coverage,
    roadApproach: routes.roadApproach,
    wearAt: routes.wearAt,
    pavingRuns: routes.pavingRuns,
    hillsideSoil,
    rockExposure: (x: number, z: number) =>
      exposure(x, z, mass(x, z), smooth(bankDistance(x, z), -1.5, 0.45)),
    tintFromGround: paintLayers.tintFromGround,
    tilledAt: gardens.tilledAt,
    meadowStand,
    meadowFringe,
    woodlandEdge,
    inCascade(x: number, z: number) {
      return (
        level.waterfalls?.some((fall) => {
          const dx = x - fall.x * U - 1,
            dz = z - fall.y * U - 1;
          const along = dx * fall.dx + dz * fall.dy;
          const profile = cascadeProfiles[region];

          return (
            along >= -13 &&
            along <= 7 &&
            Math.abs(dx * fall.dy - dz * fall.dx - streamBend(fall, along, profile)) <
              cascadeWidth(fall, along, profile) + 0.25
          );
        }) ?? false
      );
    },
    groundAt,
    heightAt,

    animate(t: number) {
      paintLayers.prepare(renderer, geo, atlasWidth, atlasHeight);
      river.animate(t);
      cascade?.animate(t);
    },
    dispose() {
      disposeCrops();
      gardens.texture.dispose();
      patches.forEach((patch) => patch.dispose());
      geo.dispose();
      paintLayers.dispose();
      routes.texture.dispose();
      routes.wearTexture.dispose();
      river.dispose();
      flowTextures.dispose();
      cascade?.dispose();
    },
  };
}
