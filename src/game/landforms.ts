// Find room for large rock formations on the map.

import type { Landform, LevelData } from './types';

export function placeLandforms(
  level: LevelData,
  foundations: Set<number>,
  cascade: Set<number>,
  random: () => number,
) {
  const { width, height, tiles, elevations } = level;
  const sites: NonNullable<LevelData['landmarks']> = [];
  level.landmarks = sites;
  if (!elevations) return;

  const occupied = new Set([
    ...foundations,
    ...cascade,
    ...(level.villageYards ?? []),
    ...Object.keys(level.villageBeds ?? {}).map(Number),
    ...level.units.map((u) => u.tileY * width + u.tileX),
    ...level.barrels.map((b) => b.tileY * width + b.tileX),
    ...level.sectors.map((s) => s.flagTileY * width + s.flagTileX),
  ]);

  const candidates: { cell: number; score: number }[] = [];

  for (let row = 2; row < height - 3; row++) {
    for (let col = 2; col < width - 3; col++) {
      const cell = row * width + col;
      let suitable = true,
        stone = 0;

      for (let dz = -1; dz <= 2 && suitable; dz++)
        for (let dx = -1; dx <= 2; dx++) {
          const i = cell + dz * width + dx,
            tile = tiles[i];
          const footprint = dx >= 0 && dx <= 1 && dz >= 0 && dz <= 1;
          if (
            occupied.has(i) ||
            (footprint ? tile !== 'ground' : !['ground', 'rock', 'forest'].includes(tile))
          ) {
            suitable = false;
            break;
          }

          if (tile === 'rock') stone++;
        }

      if (suitable) candidates.push({ cell, score: random() + 0.23 * Math.min(3, stone) });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const count = Math.min(9, 2 + Math.floor((width * height) / 1800) + Number(random() < 0.4));
  const dry = level.region === 'lava' || level.region === 'desert';

  for (const { cell } of candidates) {
    const col = cell % width,
      row = Math.floor(cell / width);
    if (sites.some((s) => Math.hypot(col - (s.cell % width), row - Math.floor(s.cell / width)) < 8))
      continue;
    const roll = random();

    const kind: Landform =
      sites.length === 0 || (sites.length > 1 && roll < 0.27)
        ? 'cave'
        : roll > (dry ? 0.46 : 0.62)
          ? 'spires'
          : 'arch';

    const downhillX =
      elevations[cell] +
      elevations[cell + width] -
      elevations[cell + 1] -
      elevations[cell + width + 1];
    const downhillZ =
      elevations[cell] +
      elevations[cell + 1] -
      elevations[cell + width] -
      elevations[cell + width + 1];
    const facing = Math.atan2(downhillX, downhillZ) + (random() - 0.5) * 0.65;
    sites.push({ cell, kind, facing, seed: Math.floor(random() * 4294967296) });
    for (const i of [cell, cell + 1, cell + width, cell + width + 1]) tiles[i] = 'landmark';
    if (sites.length === count) break;
  }
}
