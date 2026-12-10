// Army colors, including optional blueAccent and redAccent URL overrides.

import type { Team } from './types';

export type TeamColors = Record<Exclude<Team, 'neutral'>, string>;

export const defaultTeamColors: TeamColors = { blue: '#3e83d8', red: '#cf4545' };

export function readTeamColors(search: string): TeamColors {
  const params = new URLSearchParams(search);

  const accent = (team: keyof TeamColors) => {
    const color = params.get(`${team}Accent`)?.replace(/^#/, '') ?? '';
    return /^[a-f0-9]{6}$/i.test(color) ? `#${color}` : defaultTeamColors[team];
  };

  return { blue: accent('blue'), red: accent('red') };
}

export function teamInk(color: string) {
  const channels = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16));
  return (
    '#' +
    channels
      .map((value) =>
        Math.round(value * 0.67 + 84)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
