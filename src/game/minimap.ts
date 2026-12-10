// Project the battlefield and its moving markers onto the minimap.

import { TILE_SIZE } from './constants';
import type { GameSimulation, LevelData, Team } from './types';

export function mapProjection(level: LevelData) {
  const width = level.width * TILE_SIZE;
  const height = level.height * TILE_SIZE;
  const span = Math.max(width, height) * 1.035;
  return { span, left: (width - span) / 2, top: (height - span) / 2 };
}

const ink: Record<Team, string> = { blue: '#62d2ff', red: '#ff847b', neutral: '#eadfbb' };

export function renderMinimap(
  ctx: CanvasRenderingContext2D,
  sim: GameSimulation,
  corners: { x: number; y: number }[],
  terrain: HTMLCanvasElement,
) {
  const size = ctx.canvas.width;
  const { span, left, top } = mapProjection(sim.level);
  const scale = size / span;
  const x = (value: number) => (value - left) * scale;
  const y = (value: number) => (value - top) * scale;
  ctx.drawImage(terrain, 0, 0, size, size);
  ctx.fillStyle = '#06191936';
  ctx.fillRect(0, 0, size, size);
  ctx.lineJoin = 'round';

  const mark = (team: Team) => {
    ctx.fillStyle = ink[team];
    ctx.strokeStyle = '#12252c';
    ctx.lineWidth = 2.6;
    ctx.fill();
    ctx.stroke();
  };

  for (const b of sim.buildings) {
    const cx = x(b.x),
      cy = y(b.y);
    ctx.beginPath();
    if (b.kind === 'fort') {
      ctx.moveTo(cx - 8, cy - 8);
      ctx.lineTo(cx + 8, cy - 8);
      ctx.lineTo(cx + 7, cy + 3);
      ctx.lineTo(cx, cy + 10);
      ctx.lineTo(cx - 7, cy + 3);
      ctx.closePath();
    } else ctx.rect(cx - 4, cy - 4, 8, 8);

    mark(b.team);
  }

  for (const u of sim.units) {
    ctx.beginPath();
    ctx.arc(x(u.x), y(u.y), u.selected ? 4.6 : 3.2, 0, Math.PI * 2);
    mark(u.team);
  }

  for (const shrine of sim.sectors) {
    const cx = x(shrine.flagX),
      cy = y(shrine.flagY);
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx + 6, cy);
    ctx.lineTo(cx, cy + 7);
    ctx.lineTo(cx - 6, cy);
    ctx.closePath();
    mark(shrine.team);
  }

  ctx.beginPath();
  corners.forEach((p, i) => (i ? ctx.lineTo(x(p.x), y(p.y)) : ctx.moveTo(x(p.x), y(p.y))));
  ctx.closePath();
  ctx.fillStyle = '#fff8da0f';
  ctx.fill();
  ctx.strokeStyle = '#172021';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#fff1c9';
  ctx.lineWidth = 1.8;
  ctx.stroke();
}
