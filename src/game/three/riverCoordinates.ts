// Measure distance along and across a river so its texture follows the bends.

import type { LevelData } from '../types';

export function riverCoordinates(level: LevelData) {
  const { width, height, riverPaths } = level;
  if (!riverPaths?.length) return (x: number, z: number): [number, number] => [x, z];
  const size = width * height;
  const distance = new Float32Array(size).fill(Infinity);
  const across = new Float32Array(size);
  const along = new Float32Array(size);
  const station = new Map<number, number>();

  for (const path of riverPaths) {
    if (path.length < 2) continue;
    const end = station.get(path[path.length - 1]) ?? 0;

    for (let i = 0; i < path.length; i++) {
      const cell = path[i];
      const col = cell % width;
      const row = Math.floor(cell / width);
      const before = path[Math.max(0, i - 2)];
      const after = path[Math.min(path.length - 1, i + 2)];
      let dx = (after % width) - (before % width);
      let dz = Math.floor(after / width) - Math.floor(before / width);
      const length = Math.hypot(dx, dz) || 1;
      dx /= length;
      dz /= length;

      const at = end - 2 * (path.length - 1 - i);
      if (!station.has(cell)) station.set(cell, at);

      // Extend each centerline tangent over its banks, including the plunge pool.
      for (let y = Math.max(0, row - 8); y <= Math.min(height - 1, row + 8); y++)
        for (let x = Math.max(0, col - 8); x <= Math.min(width - 1, col + 8); x++) {
          const index = y * width + x,
            ox = x - col,
            oz = y - row;
          const squared = ox * ox + oz * oz;
          if (squared >= distance[index]) continue;
          distance[index] = squared;
          across[index] = 2 * (ox * dz - oz * dx);
          along[index] = at + 2 * (ox * dx + oz * dz);
        }
    }
  }

  return (x: number, z: number): [number, number] => {
    const u = x * 0.5 - 0.5,
      v = z * 0.5 - 0.5;
    const col = Math.max(0, Math.min(width - 2, Math.floor(u)));
    const row = Math.max(0, Math.min(height - 2, Math.floor(v)));
    const i = row * width + col,
      j = i + 1,
      k = i + width,
      m = k + 1;
    if (!Number.isFinite(distance[i])) return [x, z];

    const tx = u - col,
      tz = v - row;
    const sample = (field: Float32Array) =>
      (field[i] * (1 - tx) + field[j] * tx) * (1 - tz) + (field[k] * (1 - tx) + field[m] * tx) * tz;

    return [sample(across), sample(along)];
  };
}
