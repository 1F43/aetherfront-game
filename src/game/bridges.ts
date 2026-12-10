// Check crossing sites and track bridge construction from bank to bank.

import { TILE_SIZE } from './constants';
import { isTileWalkable } from './navigation';
import type { GameSimulation } from './types';

export const bridgePrice = 50;
export const bridgeSeconds = 12;
export interface BridgeSite {
  cells: number[];
  remaining: number;
  horizontal: boolean;
}

export function bridgePlacement(sim: GameSimulation, col: number, row: number) {
  const { width, height, tiles } = sim.level;
  const costError = sim.gold < bridgePrice ? 'A stone bridge costs 50 gold.' : '';
  if (col < 0 || row < 0 || col >= width || row >= height || tiles[row * width + col] !== 'water') {
    return { span: null, error: costError || 'Choose water between two banks.' };
  }
  const spans: BridgeSite[] = [];

  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
  ]) {
    function reachesBank(x: number, y: number, sign: number) {
      while (x >= 0 && x < width && y >= 0 && y < height && tiles[y * width + x] === 'bridge') {
        const axis = sim.bridgeAxes.get(y * width + x);
        if (axis !== undefined && axis !== Boolean(dx)) return false;
        x += sign * dx;
        y += sign * dy;
      }

      return isTileWalkable(sim, x, y);
    }

    let x = col,
      y = row;

    while (x - dx >= 0 && y - dy >= 0 && tiles[(y - dy) * width + x - dx] === 'water') {
      x -= dx;
      y -= dy;
    }

    if (!reachesBank(x - dx, y - dy, -1)) continue;
    const cells: number[] = [];

    while (x < width && y < height && tiles[y * width + x] === 'water') {
      cells.push(y * width + x);
      x += dx;
      y += dy;
    }

    if (
      cells.length <= 24 &&
      !cells.some((i) => sim.level.headwaterCells?.includes(i)) &&
      reachesBank(x, y, 1)
    )
      spans.push({ cells, remaining: bridgeSeconds, horizontal: !!dx });
  }

  const span = spans.sort((a, b) => a.cells.length - b.cells.length)[0];
  if (!span)
    return {
      span: null,
      error: costError || 'Choose a narrower crossing with clear ground on both banks.',
    };

  const overlaps = sim.bridgeSites.some((site) => site.cells.some((i) => span.cells.includes(i)));
  return {
    span,
    error: costError || (overlaps ? 'A bridge is already under construction here.' : ''),
  };
}

export function orderBridge(sim: GameSimulation, worldX: number, worldY: number) {
  const { span, error } = bridgePlacement(
    sim,
    Math.floor(worldX / TILE_SIZE),
    Math.floor(worldY / TILE_SIZE),
  );
  if (!span || error) return error;
  sim.gold -= bridgePrice;
  sim.bridgeSites.push(span);

  return '';
}

export function bridgeSiteAt(sim: GameSimulation, worldX: number, worldY: number) {
  const x = Math.floor(worldX / TILE_SIZE);
  const y = Math.floor(worldY / TILE_SIZE);
  const { width, height } = sim.level;
  if (x < 0 || x >= width || y < 0 || y >= height) return;

  return sim.bridgeSites.find((site) => site.cells.includes(y * width + x));
}

export function cancelBridge(sim: GameSimulation, site: BridgeSite) {
  const index = sim.bridgeSites.indexOf(site);
  if (index < 0 || site.remaining <= 0) return false;
  sim.bridgeSites.splice(index, 1);
  sim.gold += bridgePrice;

  return true;
}

export function advanceBridges(sim: GameSimulation, dt: number) {
  for (let i = sim.bridgeSites.length - 1; i >= 0; i--) {
    const site = sim.bridgeSites[i];
    site.remaining -= dt;
    if (site.remaining > 0) continue;

    for (const index of site.cells) {
      sim.level.tiles[index] = 'bridge';
      sim.bridgeAxes.set(index, site.horizontal);
    }

    sim.bridgeSites.splice(i, 1);
    sim.bridgeVersion++;
  }
}
