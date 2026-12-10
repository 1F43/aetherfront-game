// Minimum tree spacing for routes through forest tiles.

import type { TileType } from './types';

export function spaceGroves(
  tiles: TileType[],
  width: number,
  rand: () => number,
  minimumGapSquared = 5,
) {
  const candidates = tiles
    .flatMap((t, i) => (t === 'forest' ? [{ i, rank: rand() }] : []))
    .sort((a, b) => a.rank - b.rank);
  for (const { i } of candidates) tiles[i] = 'ground';

  for (const { i } of candidates) {
    const x = i % width,
      y = Math.floor(i / width);
    let clear = true;

    for (let dy = -2; dy <= 2 && clear; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if (
          dx * dx + dy * dy <= minimumGapSquared &&
          x + dx >= 0 &&
          x + dx < width &&
          tiles[(y + dy) * width + x + dx] === 'forest'
        ) {
          clear = false;
          break;
        }
      }

    if (clear) tiles[i] = 'forest';
  }
}
