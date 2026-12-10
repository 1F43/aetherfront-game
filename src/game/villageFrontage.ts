// Door positions depend on the building type and the nearest road or lane.

import type { LevelData } from './types';

export function streetFacing(level: Pick<LevelData, 'width' | 'tiles'>, id: number) {
  const col = id % level.width,
    row = Math.floor(id / level.width);
  let closest = Infinity,
    facing = 0;

  for (let dy = -4; dy <= 4; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      const x = col + dx,
        y = row + dy;
      if (x < 0 || x >= level.width || y < 0) continue;
      const tile = level.tiles[y * level.width + x];
      if (tile !== 'lane' && tile !== 'road') continue;
      const distance = dx * dx + dy * dy;
      if (distance >= closest) continue;
      closest = distance;
      facing = Math.abs(dx) > Math.abs(dy) ? (Math.sign(dx) * Math.PI) / 2 : dy < 0 ? Math.PI : 0;
    }

  return facing;
}

export function villageDoorOffset(kind?: string) {
  if (kind === 'bakehouse') return -0.4;
  if (kind === 'cottage' || kind === 'hall') return -0.22;
  if (kind === 'farmhouse' || kind === 'workshop') return 0.24;
  return 0;
}
