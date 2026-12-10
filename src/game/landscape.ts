// Place terrain features while keeping routes between objectives open.

import { spaceGroves } from './groveSpacing';
import { BUILDING_STATS } from './constants';
import type { LevelData, TileType } from './types';
import { placeVillages, siteRoadsideFlags } from './villages';

export function solidTerrain(tile: TileType) {
  return (
    tile === 'water' ||
    tile === 'rock' ||
    tile === 'forest' ||
    tile === 'village' ||
    tile === 'landmark'
  );
}

export function seedLandscape(level: LevelData, seed: number) {
  level.landscapeSeed = seed;
  let state = seed >>> 0;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const { width, height, tiles } = level;
  const used = new Uint8Array(tiles.length);
  const protectedTiles = new Uint8Array(tiles.length);
  const within = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;

  const reserve = (x: number, y: number, w: number, h: number) => {
    for (let j = y - 1; j <= y + h; j++)
      for (let i = x - 1; i <= x + w; i++) {
        if (within(i, j)) protectedTiles[j * width + i] = 1;
      }
  };

  for (const b of level.buildings) {
    const { wTiles, hTiles } = BUILDING_STATS[b.kind];
    reserve(b.tileX, b.tileY, wTiles, hTiles);
    for (let j = 0; j < hTiles; j++)
      for (let i = 0; i < wTiles; i++) {
        if (within(b.tileX + i, b.tileY + j)) used[(b.tileY + j) * width + b.tileX + i] = 1;
      }
  }

  for (const unit of [...level.units, ...level.barrels]) reserve(unit.tileX, unit.tileY, 1, 1);
  for (const b of level.barrels) if (b.kind === 'deadfall') used[b.tileY * width + b.tileX] = 1;
  for (const shrine of level.sectors) reserve(shrine.flagTileX, shrine.flagTileY, 1, 1);
  tiles.forEach((tile, index) => {
    if (solidTerrain(tile)) used[index] = 1;
  });

  const neighbors = (i: number) =>
    [i - width, i + width, i % width ? i - 1 : -1, i % width < width - 1 ? i + 1 : -1].filter(
      (n) => n >= 0 && n < tiles.length && !used[n],
    );

  const place = (x: number, y: number, kind: TileType | 'deadfall') => {
    const index = y * width + x;
    if (!within(x, y) || protectedTiles[index] || used[index] || tiles[index] !== 'ground')
      return false;
    const adjacent = neighbors(index);
    used[index] = 1;

    // Removing this tile must leave all of its former approaches connected.
    const seen = new Set<number>(adjacent.slice(0, 1));
    const queue = [...seen];

    for (let n = 0; n < queue.length && !adjacent.every((v) => seen.has(v)); n++) {
      for (const v of neighbors(queue[n]))
        if (!seen.has(v)) {
          seen.add(v);
          queue.push(v);
        }
    }

    if (!adjacent.every((v) => seen.has(v))) {
      used[index] = 0;
      return false;
    }

    if (kind === 'deadfall')
      level.barrels.push({ id: 'deadfall_' + seed + '_' + index, kind, tileX: x, tileY: y });
    else tiles[index] = kind;
    return true;
  };

  if (!level.isCustom) {
    const rows = new Set<number>(),
      cols = new Set<number>();
    tiles.forEach((tile, i) => {
      if (tile === 'water') {
        rows.add(Math.floor(i / width));
        cols.add(i % width);
      }
    });

    const vertical = rows.size >= cols.size;
    const across = vertical ? width : height;
    const length = vertical ? height : width;
    const cell = (a: number, b: number) => (vertical ? b * width + a : a * width + b);
    const phase = random() * Math.PI * 2;

    for (let b = 0; b < length; b++) {
      const water: number[] = [];
      let crossing = false;

      for (let a = 0; a < across; a++) {
        if (tiles[cell(a, b)] === 'bridge') crossing = true;
        if (tiles[cell(a, b)] === 'water') water.push(a);
      }

      if (
        crossing ||
        water.length < 2 ||
        water.length > 6 ||
        water.at(-1)! - water[0] + 1 !== water.length
      )
        continue;

      const shift = Math.round(2.25 * Math.sin(b * 0.28 + phase) + 0.7 * Math.sin(b * 0.6 - phase));
      const incoming = water.map((a) => a + shift).filter((a) => !water.includes(a));
      if (
        !incoming.length ||
        incoming.some(
          (a) =>
            a < 1 ||
            a >= across - 1 ||
            used[cell(a, b)] ||
            protectedTiles[cell(a, b)] ||
            tiles[cell(a, b)] !== 'ground',
        )
      )
        continue;

      const added: number[] = [];
      for (const a of incoming)
        if (place(vertical ? a : b, vertical ? b : a, 'water')) added.push(a);
      if (added.length !== incoming.length) {
        for (const a of added) {
          tiles[cell(a, b)] = 'ground';
          used[cell(a, b)] = 0;
        }
        continue;
      }

      for (const a of water)
        if (!water.includes(a - shift)) {
          tiles[cell(a, b)] = 'ground';
          used[cell(a, b)] = 0;
        }
    }
  }

  if (!level.isCustom) {
    const blue = level.sectors.find((sector) => sector.initialTeam === 'blue');
    const red = level.sectors.find((sector) => sector.initialTeam === 'red');
    if (blue && red) {
      const woodland = tiles.flatMap((tile, id) => (tile === 'forest' ? [id] : []));
      placeVillages(level, [
        [blue.flagTileX + 4, blue.flagTileY - 4],
        [red.flagTileX - 4, red.flagTileY + 4],
      ]);
      for (const id of woodland) if (tiles[id] === 'ground') used[id] = 0;
      tiles.forEach((tile, id) => {
        if (tile === 'village') used[id] = 1;
        if (tile === 'lane') used[id] = 0;
      });

      for (const id of level.villageYards ?? []) {
        used[id] = 0;
        protectedTiles[id] = 1;
      }
    }

    siteRoadsideFlags(level);
    for (const shrine of level.sectors) reserve(shrine.flagTileX, shrine.flagTileY, 1, 1);
  }

  const clusters = Math.max(6, Math.min(30, Math.round((width * height) / 97)));

  for (let i = 0; i < clusters; i++) {
    const kind = i % 5 === 3 ? 'water' : 'forest';

    for (let attempt = 0; attempt < 45; attempt++) {
      const start = level.buildings.find((b) => b.kind === 'fort' && b.team === 'blue');
      const byTown = i === 0 && attempt < 20 && start;
      const x = byTown
        ? start.tileX + 3 + Math.floor(random() * 6)
        : 1 + Math.floor(random() * (width - 2));
      const y = byTown
        ? start.tileY - 4 + Math.floor(random() * 12)
        : 1 + Math.floor(random() * (height - 2));
      if (!place(x, y, kind)) continue;

      for (let n = 0; n < 9; n++) {
        const dx = Math.round((random() - 0.5) * 4);
        const dy = Math.round((random() - 0.5) * 3);
        if (
          kind === 'water' &&
          ![
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(
            ([a, b]) =>
              within(x + dx + a, y + dy + b) &&
              tiles[(y + dy + b) * width + x + dx + a] === 'water',
          )
        )
          continue;

        place(x + dx, y + dy, kind);
      }

      if (kind === 'forest') {
        for (const [dx, dy] of [
          [2, 0],
          [0, -2],
          [-2, 0],
        ])
          if (place(x + dx, y + dy, 'deadfall')) break;
      }

      break;
    }
  }

  spaceGroves(tiles, width, random);
  return level;
}
