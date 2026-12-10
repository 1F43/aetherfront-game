// Describe the bends, width and drop of a waterfall.

const smooth = (x: number, low: number, high: number) => {
  const t = Math.max(0, Math.min(1, (x - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

import type { LevelData } from '../types';

export type Fall = NonNullable<LevelData['waterfalls']>[number];
export const cascadeProfiles = {
  forest: {
    width: 1.04,
    bend: 0.85,
    height: 0.4,
    firstDrop: 0.27,
    lipLength: 1.65,
    lowerLip: 1.75,
    speed: 1.55,
    froth: 0.39,
  },

  winter: {
    width: 1.32,
    bend: 0.45,
    height: 0.66,
    firstDrop: 0.68,
    lipLength: 0.8,
    lowerLip: 2.1,
    speed: 1.1,
    froth: 0.34,
  },

  lava: {
    width: 0.86,
    bend: 0.72,
    height: 0.72,
    firstDrop: 0.43,
    lipLength: 1.15,
    lowerLip: 1.8,
    speed: 0.28,
    froth: 0,
  },

  desert: {
    width: 0.48,
    bend: 1.2,
    height: 0.32,
    firstDrop: 0.33,
    lipLength: 1.85,
    lowerLip: 2.15,
    speed: 1.05,
    froth: 0.12,
  },

  falls: {
    width: 1.84,
    bend: 0.59,
    height: 0.84,
    firstDrop: 0.56,
    lipLength: 0.85,
    lowerLip: 2.25,
    speed: 2.85,
    froth: 0.96,
  },

  mountains: {
    width: 0.8,
    bend: 0.32,
    height: 0.96,
    firstDrop: 0.84,
    lipLength: 0.67,
    lowerLip: 2.05,
    speed: 2.44,
    froth: 0.78,
  },
};

type Profile = typeof cascadeProfiles.forest;
export const springStart = -12;

export function streamBend(fall: Fall, along: number, profile: Profile) {
  const reach = 1.15 + 0.96 * (1 - smooth(along, -5, -0.6));
  return (
    profile.bend *
    reach *
    (0.65 * Math.sin(along * 0.45 + fall.x) + 0.95 * Math.sin(along * 0.25 + fall.y))
  );
}

export function cascadeWidth(fall: Fall, along: number, profile: Profile) {
  const variation = 0.96 + 0.12 * Math.sin(fall.x * 1.3 + fall.y * 0.7);
  const pond = Math.max(0, 1 - ((along + 9.65) / 2.35) ** 2);
  const upstream = 0.48 + 0.19 * Math.sin(along * 0.71 + fall.x);
  const width =
    profile.width *
      variation *
      (upstream + (1 - upstream) * smooth(along, -4.8, -0.6) + 0.35 * smooth(along, 2, 4.3)) +
    1.18 * Math.sqrt(pond);

  return width * Math.sqrt(smooth(along, springStart - 0.1, springStart + 1.15));
}

export function waterHeight(fall: Fall, profile: Profile, along: number, side: number) {
  const ledge = along + 0.28 * side + 0.33 * Math.sin(side * 1.47 + fall.y);
  const upper = 1 - smooth(ledge, -0.15, profile.lipLength + 0.55);
  const lower = 1 - smooth(ledge, profile.lowerLip + 0.55, profile.lowerLip + 2);
  const head = fall.height * profile.height * 0.74;
  const grade = 0.057 * Math.max(0, -along - 1.2);

  return -0.24 + grade + head * (profile.firstDrop * upper + (1 - profile.firstDrop) * lower);
}

export function cascadeGround(
  fall: Fall,
  profile: Profile,
  x: number,
  z: number,
  original: number,
) {
  const ox = x - (fall.x * 2 + 1),
    oz = z - (fall.y * 2 + 1);
  if (Math.abs(ox) > 20 || Math.abs(oz) > 20) return original;
  const along = ox * fall.dx + oz * fall.dy;
  const side = ox * fall.dy - oz * fall.dx - streamBend(fall, along, profile);
  const width = cascadeWidth(fall, along, profile);
  const margin = Math.abs(side) - width;
  const blend =
    smooth(along, -16, -12.8) * (1 - smooth(along, 5, 8)) * (1 - smooth(margin, 1.5, 8.7));
  if (!blend) return original;

  const depth = 0.24 + 0.24 * Math.exp(-((along + 9.5) ** 2) / 4) + 0.21 * smooth(along, 2.4, 4.8);
  const shore = Math.max(margin, springStart - along);
  const crown = 0.5 + 0.35 * Math.sin(side * 0.54 + fall.y) + 0.19 * Math.cos(along * 0.62);
  const shoulder = smooth(shore, -0.72, 1.1);
  const bankHeight = waterHeight(fall, profile, along + 0.43, side);
  const bed = bankHeight - depth + (depth + crown) * shoulder;

  return original + (bed - original) * blend;
}
