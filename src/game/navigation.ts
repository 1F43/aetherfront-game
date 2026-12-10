// Find routes that leave enough room for each unit to clear obstacles and bridge rails.

import { solidTerrain } from './landscape';
import { floodDepth } from './battleEvents';
import { BRIDGE_LANE_HALF_TILES, TILE_SIZE } from './constants';
import type { GameSimulation, LevelData, TileType } from './types';

type Point = { x: number; y: number };
type Goal = Point & { w?: number; h?: number };
type Footprint = Point & { radius: number };
type PathOptions = { range?: number; avoid?: Footprint[] };
type Destination = { tile: number; point: Point };

const DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const roadSpeed = 1.38;

function terrainSpeed(tile: TileType | undefined) {
  if (tile === 'road') return roadSpeed;
  if (tile === 'bridge') return 1.24;
  if (tile === 'lane') return 1.15;
  return 0.68;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function bridgeIsHorizontal(level: LevelData, axes: Map<number, boolean>, tile: number) {
  return (
    axes.get(tile) ??
    ((tile % level.width > 0 && level.tiles[tile - 1] === 'bridge') ||
      (tile % level.width < level.width - 1 && level.tiles[tile + 1] === 'bridge') ||
      level.tiles[tile - level.width] === 'water')
  );
}

function bridgeSlack(radius: number) {
  return Math.max(0.01, BRIDGE_LANE_HALF_TILES * TILE_SIZE - radius);
}

function crossesRail(along: number, side: number, run: number, drift: number, slack: number) {
  let enter = 0,
    exit = 1;
  if (run === 0) {
    if (along < 0 || along >= TILE_SIZE) return false;
  } else {
    const a = -along / run,
      b = (TILE_SIZE - along) / run;
    enter = Math.max(0, Math.min(a, b));
    exit = Math.min(1, Math.max(a, b));
    if (enter >= exit) return false;
  }

  const a = side + drift * enter,
    b = side + drift * exit;
  const low = Math.min(a, b),
    high = Math.max(a, b),
    half = TILE_SIZE / 2;

  return high >= -half && low < half && (low < -slack - 1e-7 || high > slack + 1e-7);
}

export function distanceToGoal(point: Point, goal: Goal) {
  return Math.hypot(
    Math.max(0, Math.abs(point.x - goal.x) - (goal.w ?? 0) / 2),
    Math.max(0, Math.abs(point.y - goal.y) - (goal.h ?? 0) / 2),
  );
}

export function isTileWalkable(
  sim: GameSimulation,
  tx: number,
  ty: number,
  ignoreBuildingId?: string,
): boolean {
  if (tx < 0 || ty < 0 || tx >= sim.level.width || ty >= sim.level.height) return false;
  const tile = sim.level.tiles[ty * sim.level.width + tx];
  if (solidTerrain(tile)) return false;
  if (sim.deadfalls.has(ty * sim.level.width + tx)) return false;

  for (const b of sim.buildings) {
    if (b.hp <= 0 || b.id === ignoreBuildingId) continue;
    if (
      tx >= b.tileX &&
      tx < b.tileX + b.w / TILE_SIZE &&
      ty >= b.tileY &&
      ty < b.tileY + b.h / TILE_SIZE
    ) {
      return false;
    }
  }

  return true;
}

export class NavigationGrid {
  private readonly blocked: Set<number>;
  private readonly width: number;
  private readonly height: number;
  private readonly regions: number[][] = [];
  private regionLabels?: Uint32Array;

  constructor(private readonly sim: GameSimulation) {
    this.width = sim.level.width;
    this.height = sim.level.height;
    this.blocked = new Set(sim.deadfalls);

    for (const b of sim.buildings) {
      if (b.hp <= 0) continue;
      const wTiles = b.w / TILE_SIZE,
        hTiles = b.h / TILE_SIZE;
      for (let y = b.tileY; y < Math.min(this.height, b.tileY + hTiles); y++) {
        for (let x = b.tileX; x < Math.min(this.width, b.tileX + wTiles); x++) {
          if (x >= 0 && y >= 0) this.blocked.add(y * this.width + x);
        }
      }
    }
  }

  private walkable(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    const index = y * this.width + x;
    return !this.blocked.has(index) && !solidTerrain(this.sim.level.tiles[index]);
  }

  private bridgeAxis(x: number, y: number) {
    const id = y * this.width + x;
    if (this.sim.level.tiles[id] === 'bridge')
      return bridgeIsHorizontal(this.sim.level, this.sim.bridgeAxes, id);
  }

  private tileSpeed(tile: number) {
    const speed = terrainSpeed(this.sim.level.tiles[tile]);
    return this.sim.events.flood.has(tile) ? speed * (1 - 0.55 * floodDepth(this.sim)) : speed;
  }

  speedAt(point: Point) {
    return this.tileSpeed(
      Math.floor(point.y / TILE_SIZE) * this.width + Math.floor(point.x / TILE_SIZE),
    );
  }

  private travelCost(from: Point, to: Point) {
    const dx = to.x - from.x,
      dy = to.y - from.y;
    const distance = Math.hypot(dx, dy) / TILE_SIZE;
    if (!distance) return 0;
    const stepX = Math.sign(dx),
      stepY = Math.sign(dy);
    let x = Math.floor(from.x / TILE_SIZE);
    let y = Math.floor(from.y / TILE_SIZE);
    let crossX = dx ? ((x + Number(dx > 0)) * TILE_SIZE - from.x) / dx : Infinity;
    let crossY = dy ? ((y + Number(dy > 0)) * TILE_SIZE - from.y) / dy : Infinity;
    let time = 0,
      cost = 0;

    while (time < 1) {
      const next = Math.min(crossX, crossY, 1);
      cost += (next - time) / this.tileSpeed(y * this.width + x);
      if (crossX <= next) {
        x += stepX;
        crossX += TILE_SIZE / Math.abs(dx);
      }

      if (crossY <= next) {
        y += stepY;
        crossY += TILE_SIZE / Math.abs(dy);
      }
      time = next;
    }

    return distance * cost;
  }

  canTravel(from: Point, to: Point, radius: number) {
    const minX = Math.min(from.x, to.x);
    const maxX = Math.max(from.x, to.x);
    const minY = Math.min(from.y, to.y);
    const maxY = Math.max(from.y, to.y);

    if (
      minX < radius ||
      maxX > this.width * TILE_SIZE - radius ||
      minY < radius ||
      maxY > this.height * TILE_SIZE - radius
    )
      return false;

    const dx = to.x - from.x,
      dy = to.y - from.y;

    // Clip the segment to each expanded tile column before checking its rows.
    for (
      let x = Math.floor((minX - radius) / TILE_SIZE);
      x < Math.ceil((maxX + radius) / TILE_SIZE);
      x++
    ) {
      const left = x * TILE_SIZE - radius;
      const right = (x + 1) * TILE_SIZE + radius;
      let first = 0,
        last = 1;

      if (dx !== 0) {
        const a = (left - from.x) / dx,
          b = (right - from.x) / dx;
        first = Math.max(0, Math.min(a, b));
        last = Math.min(1, Math.max(a, b));
        if (first >= last) continue;
      }

      const a = from.y + dy * first,
        b = from.y + dy * last;
      const top = Math.floor((Math.min(a, b) - radius) / TILE_SIZE);
      const bottom = Math.ceil((Math.max(a, b) + radius) / TILE_SIZE);

      for (let y = Math.max(0, top); y < Math.min(this.height, bottom); y++) {
        if (!this.walkable(x, y)) return false;
        const axis = this.bridgeAxis(x, y);
        if (axis === undefined) continue;
        const px = from.x - x * TILE_SIZE;
        const py = from.y - y * TILE_SIZE;
        const half = TILE_SIZE / 2;

        if (
          axis
            ? crossesRail(px, py - half, dx, dy, bridgeSlack(radius))
            : crossesRail(py, px - half, dy, dx, bridgeSlack(radius))
        )
          return false;
      }
    }

    return true;
  }

  private pointInTile(x: number, y: number, goal: Point, radius: number): Point {
    const left = x * TILE_SIZE,
      top = y * TILE_SIZE;
    const right = left + TILE_SIZE,
      bottom = top + TILE_SIZE;

    const point = {
      x: clamp(
        goal.x,
        left + (this.walkable(x - 1, y) ? 0.01 : radius),
        right - (this.walkable(x + 1, y) ? 0.01 : radius),
      ),
      y: clamp(
        goal.y,
        top + (this.walkable(x, y - 1) ? 0.01 : radius),
        bottom - (this.walkable(x, y + 1) ? 0.01 : radius),
      ),
    };

    const axis = this.bridgeAxis(x, y);
    if (axis !== undefined) {
      const key = axis ? 'y' : 'x';
      const center = (axis ? top : left) + TILE_SIZE / 2;
      point[key] = clamp(point[key], center - bridgeSlack(radius), center + bridgeSlack(radius));
    }

    const dx = point.x < left + radius ? -1 : point.x > right - radius ? 1 : 0;
    const dy = point.y < top + radius ? -1 : point.y > bottom - radius ? 1 : 0;
    if (dx === 0 || dy === 0 || this.walkable(x + dx, y + dy)) return point;

    const safeX = dx < 0 ? left + radius : right - radius;
    const safeY = dy < 0 ? top + radius : bottom - radius;
    return dist(safeX, point.y, goal.x, goal.y) <= dist(point.x, safeY, goal.x, goal.y)
      ? { x: safeX, y: point.y }
      : { x: point.x, y: safeY };
  }

  recoverPosition(position: Point, radius: number): Point | undefined {
    if (this.canTravel(position, position, radius)) return position;
    const x = Math.floor(position.x / TILE_SIZE);
    const y = Math.floor(position.y / TILE_SIZE);
    let closest: Point | undefined;
    let distance = Infinity;

    for (let ny = y - 1; ny <= y + 1; ny++) {
      for (let nx = x - 1; nx <= x + 1; nx++) {
        if (!this.walkable(nx, ny)) continue;
        const point = this.pointInTile(nx, ny, position, radius);
        const d = dist(point.x, point.y, position.x, position.y);
        if (d < distance) {
          closest = point;
          distance = d;
        }
      }
    }

    return closest;
  }

  private connectedTiles(start: number, labels: Uint32Array) {
    if (labels[start]) return this.regions[labels[start] - 1];
    const tiles = [start];
    const label = this.regions.push(tiles);
    labels[start] = label;

    for (let i = 0; i < tiles.length; i++) {
      const x = tiles[i] % this.width;
      const y = Math.floor(tiles[i] / this.width);

      for (let dir = 0; dir < 4; dir++) {
        const [dx, dy] = DIRECTIONS[dir];
        const nx = x + dx,
          ny = y + dy;
        if (!this.walkable(nx, ny)) continue;
        const horizontal = dx !== 0;
        const here = this.bridgeAxis(x, y);
        const there = this.bridgeAxis(nx, ny);

        if (
          (here !== undefined && here !== horizontal) ||
          (there !== undefined && there !== horizontal)
        )
          continue;
        const next = ny * this.width + nx;
        if (labels[next]) continue;
        labels[next] = label;
        tiles.push(next);
      }
    }

    return tiles;
  }

  private distanceToTile(x: number, y: number, point: Point) {
    const left = x * TILE_SIZE,
      top = y * TILE_SIZE;
    return dist(
      point.x,
      point.y,
      clamp(point.x, left, left + TILE_SIZE),
      clamp(point.y, top, top + TILE_SIZE),
    );
  }

  private resolveDestination(
    start: number,
    goal: Point,
    radius: number,
    avoid: Footprint[],
  ): Destination {
    const labels = (this.regionLabels ??= new Uint32Array(this.width * this.height));
    const tiles = this.connectedTiles(start, labels);
    const goalTile = Math.floor(goal.y / TILE_SIZE) * this.width + Math.floor(goal.x / TILE_SIZE);
    const overlaps = (point: Point) =>
      avoid.some((p) => dist(p.x, p.y, point.x, point.y) < p.radius + radius + 2);

    if (
      labels[goalTile] === labels[start] &&
      this.canTravel(goal, goal, radius) &&
      !overlaps(goal)
    ) {
      return { tile: goalTile, point: goal };
    }

    let best = { tile: start, point: this.center(start) };
    let bestScore = Infinity;

    for (const tile of tiles) {
      const x = tile % this.width,
        y = Math.floor(tile / this.width);
      if (this.distanceToTile(x, y, goal) >= bestScore) continue;
      const point = this.pointInTile(x, y, goal, radius);

      for (const candidate of avoid.length ? [point, this.center(tile)] : [point]) {
        const score =
          dist(candidate.x, candidate.y, goal.x, goal.y) +
          (overlaps(candidate) ? TILE_SIZE * 2 : 0);
        if (score >= bestScore) continue;
        best = { tile, point: candidate };
        bestScore = score;
      }
    }

    return best;
  }

  findPath(
    from: Point,
    goal: Goal,
    radius: number,
    { range, avoid = [] }: PathOptions = {},
  ): Point[] {
    const start = this.recoverPosition(from, radius);
    if (!start) return [];
    if (range !== undefined && distanceToGoal(start, goal) <= range)
      return [{ x: start.x, y: start.y }];

    const width = this.width;
    const size = width * this.height;
    const sx = Math.floor(start.x / TILE_SIZE);
    const sy = Math.floor(start.y / TILE_SIZE);
    const startTile = sy * width + sx;
    const destination =
      range === undefined ? this.resolveDestination(startTile, goal, radius, avoid) : undefined;
    const target = destination?.point ?? goal;
    const costs = new Float64Array(size).fill(Infinity);
    const previous = new Int32Array(size).fill(-1);
    const closed = new Uint8Array(size);
    const open = new PathQueue();
    const nearGoal = range === undefined ? 0 : range + TILE_SIZE / Math.SQRT2;

    const heuristic = (x: number, y: number) =>
      Math.max(
        0,
        distanceToGoal({ x: (x + 0.5) * TILE_SIZE, y: (y + 0.5) * TILE_SIZE }, target) - nearGoal,
      ) /
      (roadSpeed * TILE_SIZE);

    costs[startTile] = 0;
    open.push(startTile, heuristic(sx, sy));

    let end: Destination | undefined;

    while (open.length) {
      const tile = open.pop();
      if (closed[tile]) continue;
      closed[tile] = 1;
      const x = tile % width,
        y = Math.floor(tile / width);

      if (tile === destination?.tile) {
        end = destination;
        break;
      }

      if (range !== undefined) {
        const point = this.pointInTile(x, y, goal, radius);
        if (distanceToGoal(point, goal) <= range) {
          end = { tile, point };
          break;
        }
      }

      for (const [dx, dy] of DIRECTIONS) {
        const nx = x + dx,
          ny = y + dy;
        if (!this.walkable(nx, ny)) continue;
        const next = ny * width + nx;
        if (closed[next]) continue;
        const diagonal = dx !== 0 && dy !== 0;

        if (diagonal && (!this.walkable(nx, y) || !this.walkable(x, ny))) continue;

        if (
          (this.sim.level.tiles[tile] === 'bridge' || this.sim.level.tiles[next] === 'bridge') &&
          !this.canTravel(this.center(tile), this.center(next), radius)
        )
          continue;
        const pace = (1 / this.tileSpeed(tile) + 1 / this.tileSpeed(next)) / 2;
        const cost = costs[tile] + (diagonal ? Math.SQRT2 : 1) * pace;
        if (cost >= costs[next]) continue;
        costs[next] = cost;
        previous[next] = tile;
        open.push(next, cost + heuristic(nx, ny));
      }
    }

    if (!end) return [];
    const points = [end.point];
    for (let tile = end.tile; tile !== -1; tile = previous[tile]) points.push(this.center(tile));
    points.reverse();

    const path: Point[] = [];
    let anchor = start;

    for (let i = 0; i < points.length; i++) {
      let bestCost = this.travelCost(anchor, points[i]);

      while (i + 1 < points.length && this.canTravel(anchor, points[i + 1], radius)) {
        // A straight line through slow terrain can take longer than the detour.
        const shortcut = this.travelCost(anchor, points[i + 1]);
        if (shortcut > bestCost + this.travelCost(points[i], points[i + 1]) + 1e-6) break;
        bestCost = shortcut;
        i++;
      }

      anchor = points[i];
      path.push(anchor);
    }

    return path;
  }

  private center(tile: number): Point {
    return {
      x: ((tile % this.width) + 0.5) * TILE_SIZE,
      y: (Math.floor(tile / this.width) + 0.5) * TILE_SIZE,
    };
  }
}

class PathQueue {
  private items: { tile: number; priority: number }[] = [];

  get length() {
    return this.items.length;
  }

  push(tile: number, priority: number) {
    const items = this.items;
    let i = items.length;
    const entry = { tile, priority };
    items.push(entry);

    while (i > 0) {
      const parent = Math.floor((i - 1) / 2);
      if (items[parent].priority <= priority) break;
      items[i] = items[parent];
      i = parent;
    }

    items[i] = entry;
  }

  pop() {
    const items = this.items;
    const first = items[0];
    const last = items.pop()!;
    if (items.length === 0) return first.tile;
    let i = 0;

    while (i * 2 + 1 < items.length) {
      let child = i * 2 + 1;
      if (child + 1 < items.length && items[child + 1].priority < items[child].priority) child++;
      if (items[child].priority >= last.priority) break;
      items[i] = items[child];
      i = child;
    }

    items[i] = last;
    return first.tile;
  }
}

export function dist(x1: number, y1: number, x2: number, y2: number) {
  return Math.hypot(x2 - x1, y2 - y1);
}
