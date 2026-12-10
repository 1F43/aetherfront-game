// Sample the terrain height around hills and building sites.

import { BUILDING_STATS } from '../constants';
import type { LevelData } from '../types';

function hillside(a: number, b: number, c: number, d: number, t: number) {
  const delta = c - b;
  if (delta === 0) return b;
  const tangent = (neighbor: number) =>
    delta * neighbor > 0 ? (2 * delta * neighbor) / (delta + neighbor) : 0;

  return (
    b + t * t * (3 - 2 * t) * delta + t * (1 - t) * ((1 - t) * tangent(b - a) - t * tangent(d - c))
  );
}

export function createElevation(level: LevelData, tileSize: number) {
  const { width, height } = level;
  const stride = width + 1;
  const values = new Float32Array(stride * (height + 1));
  const phase = ((level.landscapeSeed ?? width * 53) % 701) * 0.17;
  const shoreDistance = new Float32Array(values.length).fill(4);

  for (let row = 0; row < height; row++)
    for (let col = 0; col < width; col++) {
      const t = level.tiles[row * width + col];
      if (t !== 'water' && t !== 'bridge') continue;

      for (let z = Math.max(0, row - 3); z <= Math.min(height, row + 4); z++)
        for (let x = Math.max(0, col - 3); x <= Math.min(width, col + 4); x++) {
          const index = z * stride + x;
          const dx = Math.max(0, Math.abs(x - col - 0.5) - 0.5);
          const dz = Math.max(0, Math.abs(z - row - 0.5) - 0.5);
          shoreDistance[index] = Math.min(shoreDistance[index], Math.hypot(dx, dz));
        }
    }

  for (let z = 0; z <= height; z++)
    for (let x = 0; x <= width; x++) {
      const shore = Math.min(
        shoreDistance[z * stride + x],
        x + 1,
        z + 1,
        width + 1 - x,
        height + 1 - z,
      );

      const roll = level.elevations
        ? 0.2 + level.elevations[Math.min(z, height - 1) * width + Math.min(x, width - 1)] * 3.8
        : 1.22 +
          0.75 * Math.sin(x * 0.23 + phase) * Math.cos(z * 0.25 - phase) +
          0.42 * Math.cos(z * 0.43 + x * 0.15 + phase);
      values[z * stride + x] = roll * Math.min(1, Math.max(0, shore / 3));
    }

  for (const b of level.buildings) {
    const { wTiles, hTiles } = BUILDING_STATS[b.kind];
    const plateau = values[b.tileY * stride + b.tileX];
    for (let j = b.tileY; j <= Math.min(height, b.tileY + hTiles); j++)
      for (let i = b.tileX; i <= Math.min(width, b.tileX + wTiles); i++) {
        values[j * stride + i] = plateau;
      }
  }

  return (wx: number, wz: number) => {
    const px = Math.min(width, Math.max(0, wx / tileSize));
    const pz = Math.min(height, Math.max(0, wz / tileSize));
    const x = Math.min(width - 1, Math.floor(px));
    const z = Math.min(height - 1, Math.floor(pz));

    const across = (row: number) => {
      const i = row * stride;
      return hillside(
        values[i + Math.max(0, x - 1)],
        values[i + x],
        values[i + x + 1],
        values[i + Math.min(width, x + 2)],
        px - x,
      );
    };

    return hillside(
      across(Math.max(0, z - 1)),
      across(z),
      across(z + 1),
      across(Math.min(height, z + 2)),
      pz - z,
    );
  };
}
