// Set how aggressively the opposing army recruits and attacks.

import type { AiDifficulty } from './types';

export const DIFFICULTIES = {
  practice: {
    label: 'Practice',
    description:
      'Crimson holds its side of the map. Learn to capture shrines and field an army at your pace.',
    opening: Infinity,
    interval: 12,
    scouts: 0,
    movement: 0.75,
    production: 0.42,
    damage: 0.6,
    firstWave: Infinity,
    waveInterval: Infinity,
    force: Infinity,
    raidShare: 0,
    seizeOwned: false,
    hijack: false,
    adapt: false,
  },

  easy: {
    label: 'Easy',
    description:
      'A 45-second head start. Crimson scouts slowly and gives you time before its first raid.',
    opening: 45,
    interval: 10,
    scouts: 1,
    movement: 0.82,
    production: 0.58,
    damage: 0.76,
    firstWave: 155,
    waveInterval: 75,
    force: 9,
    raidShare: 0.25,
    seizeOwned: false,
    hijack: false,
    adapt: false,
  },

  normal: {
    label: 'Standard',
    description: 'Crimson scouts neutral shrines and attacks in measured waves.',
    opening: 32,
    interval: 8,
    scouts: 1,
    movement: 0.92,
    production: 0.73,
    damage: 0.9,
    firstWave: 105,
    waveInterval: 55,
    force: 8,
    raidShare: 0.36,
    seizeOwned: true,
    hijack: false,
    adapt: false,
  },

  hard: {
    label: 'Veteran',
    description: 'Crimson contests your territory, boards empty vehicles, and changes production.',
    opening: 11,
    interval: 3.4,
    scouts: 4,
    movement: 1,
    production: 1,
    damage: 1,
    firstWave: 48,
    waveInterval: 30,
    force: 6,
    raidShare: 0.48,
    seizeOwned: true,
    hijack: true,
    adapt: true,
  },

  ruthless: {
    label: 'Ruthless',
    description: 'Fast expansion, frequent raids, and faster Crimson reinforcements.',
    opening: 5,
    interval: 2.2,
    scouts: 6,
    movement: 1.06,
    production: 1.12,
    damage: 1.06,
    firstWave: 28,
    waveInterval: 21,
    force: 5,
    raidShare: 0.58,
    seizeOwned: true,
    hijack: true,
    adapt: true,
  },
} satisfies Record<
  AiDifficulty,
  {
    label: string;
    description: string;
    opening: number;
    interval: number;
    scouts: number;
    movement: number;
    production: number;
    damage: number;
    firstWave: number;
    waveInterval: number;
    force: number;
    raidShare: number;
    seizeOwned: boolean;
    hijack: boolean;
    adapt: boolean;
  }
>;

export const DIFFICULTY_LEVELS = Object.keys(DIFFICULTIES) as AiDifficulty[];

export function normalizeDifficulty(value: unknown): AiDifficulty {
  return typeof value === 'string' && Object.hasOwn(DIFFICULTIES, value)
    ? (value as AiDifficulty)
    : 'normal';
}
