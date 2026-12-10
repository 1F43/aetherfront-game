// Fit a bridge deck to the height and slope of both banks.

import { MathUtils } from 'three';
import type { BridgeDesign } from '../bridgeDesigns';
import { BRIDGE_LANE_HALF_TILES, WORLD_UNITS_PER_TILE } from '../constants';
import { riverLevel } from './river';

type BankHeight = (along: number, side: number) => number;
export type BridgeBank = {
  edge: number;
  reach: number;
  turn: number;
  roadHalfWidth: number;
  approach?: (at: number) => { side: number; slope: number } | undefined;
};

const { lerp, clamp } = MathUtils;
const laneHalfWidth = BRIDGE_LANE_HALF_TILES * WORLD_UNITS_PER_TILE;
// Keep the full travel lane over water. Dry landings have room to turn into the road.
const bendRoom = (halfWidth: number, landing = 0) =>
  Math.max(0, 0.75 * halfWidth - laneHalfWidth + landing);
const landingAllowance = (reach: number) => 0.17 * Math.min(1, (reach / 1.12) ** 2);

function findLanding(bank: BridgeBank, sign: number, halfWidth: number, ground: BankHeight) {
  if (!bank.reach)
    return { at: bank.edge, side: 0, height: riverLevel + 0.48, tilt: 0, slope: 0, road: false };
  let best = { at: bank.edge, side: 0, height: 0, tilt: 0, slope: 0, road: false };
  let lowestCost = Infinity;

  for (let reach = 0.65; reach < bank.reach + 0.25; reach += 0.25) {
    const at = bank.edge + sign * Math.min(reach, bank.reach);
    const road = bank.approach?.(at);
    const allowance = road ? landingAllowance(Math.abs(at - bank.edge)) : 0;
    const room = bendRoom(halfWidth, allowance);
    const target = road?.side ?? bank.turn;
    const slope = clamp(road?.slope ?? 0, -0.4, 0.4);
    const normal = 1 / Math.hypot(1, slope);

    for (const offset of [0, -0.12, 0.12]) {
      const side = clamp(target + offset, -room * 0.9, room * 0.9);
      const heights = [-1, -0.5, 0, 0.5, 1].map((f) =>
        ground(at - f * halfWidth * slope * normal, side + f * halfWidth * normal),
      );
      const sorted = [...heights].sort((a, b) => a - b);
      const height = sorted[2];
      const wet = Math.max(0, riverLevel + 0.12 - sorted[0]);

      const cost =
        6 * wet +
        (sorted[4] - sorted[0]) +
        Math.abs(heights[2] - height) +
        0.1 * Math.abs(reach - 1.15) +
        (road
          ? 0.88 * Math.abs(side - target)
          : bank.approach
            ? 0.7
            : 0.15 * Math.abs(side - target));

      if (cost >= lowestCost) continue;
      lowestCost = cost;
      const tilt = clamp((heights[3] - heights[1]) / halfWidth, -0.065, 0.065);
      best = {
        at,
        side,
        height: Math.max(riverLevel + 0.07, height + 0.035),
        tilt,
        slope,
        road: Boolean(road),
      };
    }
  }

  return best;
}

export function bridgeProfile(
  nearBank: BridgeBank,
  farBank: BridgeBank,
  design: BridgeDesign,
  seed: number,
  ground: BankHeight,
) {
  let state = seed >>> 0;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const span = farBank.edge - nearBank.edge;
  const spanScale = MathUtils.smoothstep(span, 2, 12);
  const minimumWidth = laneHalfWidth / 0.78;
  const nearWidth = Math.max(minimumWidth, nearBank.roadHalfWidth);
  const farWidth = Math.max(minimumWidth, farBank.roadHalfWidth);

  const near = findLanding(nearBank, -1, nearWidth, ground);
  const far = findLanding(farBank, 1, farWidth, ground);
  const length = far.at - near.at;
  const direction = random() < 0.5 ? -1 : 1;
  const waist = Math.max(minimumWidth, (nearWidth + farWidth) * 0.5 * (0.96 + 0.04 * random()));

  const nearExtension = nearBank.edge - near.at;
  const farExtension = far.at - farBank.edge;
  const nearAllowance = near.road ? landingAllowance(nearExtension) : 0;
  const farAllowance = far.road ? landingAllowance(farExtension) : 0;
  const nearRoom = bendRoom(nearWidth, nearAllowance);
  const farRoom = bendRoom(farWidth, farAllowance);
  const startTurn = nearRoom ? near.side / nearRoom : 0;
  const endTurn = farRoom ? far.side / farRoom : 0;
  const bow = near.road || far.road ? 0 : direction * (0.66 + 0.19 * random());
  const turnSpeed = near.road || far.road ? clamp(length / 0.95, 2, 8) : 2;
  const handle = (2 * length) / (3 * turnSpeed);
  const nearControl = nearRoom ? clamp(startTurn + (near.slope * handle) / nearRoom, -1, 1) : 0;
  const farControl = farRoom ? clamp(endTurn - (far.slope * handle) / farRoom, -1, 1) : 0;
  const turnIn = near.road ? nearControl : bow;
  const turnOut = far.road ? farControl : bow;

  const camber = design.camber * Math.min(1, length / 9) * (0.85 + 0.3 * random());
  const clearance = Math.max(0, Math.min(near.height, far.height) - riverLevel - 0.14);
  const rise = Math.max(camber, -clearance);
  const memberScale = 0.68 + 0.18 * spanScale + 0.14 * clamp((waist - minimumWidth) / 0.4, 0, 1);

  function section(at: number) {
    const t = clamp((at - near.at) / length, 0, 1),
      u = 1 - t;
    const blend = t * t * (3 - 2 * t),
      arch = 4 * t * u;
    const halfWidth = lerp(lerp(nearWidth, farWidth, blend), waist, arch);
    const nearBlend = nearAllowance ? clamp((nearBank.edge - at) / nearExtension, 0, 1) : 0;
    const farBlend = farAllowance ? clamp((at - farBank.edge) / farExtension, 0, 1) : 0;
    const landing =
      nearAllowance * nearBlend ** 2 * (3 - 2 * nearBlend) +
      farAllowance * farBlend ** 2 * (3 - 2 * farBlend);
    const landingRate =
      (nearAllowance ? (-6 * nearAllowance * nearBlend * (1 - nearBlend)) / nearExtension : 0) +
      (farAllowance ? (6 * farAllowance * farBlend * (1 - farBlend)) / farExtension : 0);
    const room = bendRoom(halfWidth, landing);
    const s = (1 - u ** turnSpeed + t ** turnSpeed) * 0.5,
      v = 1 - s;
    const sRate = turnSpeed * 0.5 * (u ** (turnSpeed - 1) + t ** (turnSpeed - 1));
    const steering =
      v * v * v * startTurn +
      3 * s * v * v * turnIn +
      3 * s * s * v * turnOut +
      s * s * s * endTurn;
    const steeringRate =
      sRate *
      3 *
      (v * v * (turnIn - startTurn) + 2 * s * v * (turnOut - turnIn) + s * s * (endTurn - turnOut));
    const widthRate =
      6 * t * u * (farWidth - nearWidth) * (1 - arch) +
      4 * (1 - 2 * t) * (waist - lerp(nearWidth, farWidth, blend));
    const center = steering * room;
    const slope =
      room > 0
        ? (steeringRate * room + steering * 0.75 * widthRate) / length + steering * landingRate
        : 0;
    const normal = 1 / Math.hypot(1, slope);
    const height = lerp(near.height, far.height, t) + rise * 4 * t * u;
    const tilt = lerp(near.tilt, far.tilt, blend) * (1 - arch);

    return { center, slope, normal, halfWidth, height, tilt };
  }

  function point(at: number, fraction: number) {
    const s = section(at),
      across = fraction * s.halfWidth;
    return {
      at: at - across * s.slope * s.normal,
      side: s.center + across * s.normal,
      height: s.height + across * s.tilt,
    };
  }

  function heightAt(along: number, side: number, start: number, end: number) {
    let at = clamp(along, start, end);

    for (let i = 0; i < 5; i++) {
      const s = section(at);
      const next = clamp(along + (side - s.center) * s.slope, start, end);
      if (Math.abs(next - at) < 0.0001) break;
      at = next;
    }

    let s = section(at);
    let tangent = along - at + (side - s.center) * s.slope;
    if (Math.abs(clamp(at + tangent, start, end) - at) > 0.001) {
      let low = Math.max(start, along - 1.5);
      let high = Math.min(end, along + 1.5);

      for (let i = 0; i < 12 && low < high; i++) {
        at = (low + high) * 0.5;
        s = section(at);
        tangent = along - at + (side - s.center) * s.slope;
        if (tangent > 0) low = at;
        else high = at;
      }
    }

    if ((at === start && tangent < -0.001) || (at === end && tangent > 0.001)) return -Infinity;
    const across = (side - s.center - (along - at) * s.slope) * s.normal;
    return Math.abs(across) <= s.halfWidth ? s.height + across * s.tilt : -Infinity;
  }

  return { start: near.at, end: far.at, memberScale, point, heightAt };
}
