// Pick weather fronts from the map seed and blend between them over time.

import type { LevelData } from './types';

type Region = NonNullable<LevelData['region']>;
type Condition = 'clear' | 'cloudy' | 'haze' | 'rain' | 'thunder' | 'snow' | 'blizzard';
interface Climate {
  description: string;
  odds: Partial<Record<Condition, number>>;
  horizon: number;
  zenith: number;
  stretch: number;
}

export const climates: Record<Region, Climate> = {
  forest: {
    description:
      'Fair skies and banks of soft cloud are common. Showers water the vale, with occasional thunderstorms.',
    odds: { clear: 45, cloudy: 35, rain: 16, thunder: 4 },
    horizon: 0xb7cec1,
    zenith: 0x5996c9,
    stretch: 1.05,
  },
  winter: {
    description:
      'Snow falls most days. Strong winds can turn flurries into a blizzard, though clear spells bring pale blue skies.',
    odds: { clear: 14, cloudy: 14, snow: 43, blizzard: 29 },
    horizon: 0xcadce4,
    zenith: 0x81aaca,
    stretch: 1.85,
  },
  lava: {
    description:
      'Ash haze often hangs over the lava channels. Dark cloud banks occasionally bring a thunderstorm.',
    odds: { clear: 20, haze: 57, cloudy: 18, thunder: 5 },
    horizon: 0xbe8e78,
    zenith: 0x806e89,
    stretch: 1.45,
  },
  desert: {
    description:
      'Most days are clear, with high wisps of cloud. Dust often veils the horizon and rain is rare.',
    odds: { clear: 72, haze: 23, cloudy: 4, rain: 1 },
    horizon: 0xebc793,
    zenith: 0x559bc6,
    stretch: 2.5,
  },
  falls: {
    description:
      'Low clouds spill over the falls. Rain is common, and thunderstorms roll through more often here than anywhere else.',
    odds: { clear: 14, cloudy: 29, rain: 42, thunder: 15 },
    horizon: 0xaacdcf,
    zenith: 0x6095a8,
    stretch: 1.2,
  },
  mountains: {
    description:
      'Long cloud bands snag on the peaks. Rain and thunder cross the pass, and colder fronts bring snow or a blizzard.',
    odds: { clear: 23, cloudy: 32, rain: 13, thunder: 6, snow: 19, blizzard: 7 },
    horizon: 0xb9b9cf,
    zenith: 0x687fa8,
    stretch: 2.05,
  },
};

function conditions(
  cover: number,
  overcast: number,
  mist: number,
  rain = 0,
  snow = 0,
  thunder = 0,
) {
  return { cover, overcast, mist, rain, snow, thunder };
}

const conditionsByName = {
  clear: conditions(0.16, 0.02, 0),
  cloudy: conditions(0.56, 0.25, 0.12),
  haze: conditions(0.27, 0.16, 0.9),
  rain: conditions(0.78, 0.64, 0.52, 0.56),
  thunder: conditions(0.94, 0.9, 0.67, 1, 0, 1),
  snow: conditions(0.66, 0.43, 0.42, 0, 0.4),
  blizzard: conditions(0.93, 0.73, 1, 0, 1),
};

const FRONT_BLEND_SECONDS = 22;
const MAX_RAIN_SECONDS = 55;
const DRY_BREAK_SECONDS = 50;
const RAIN_BLEND_SECONDS = 12;

function smoothBlend(progress: number) {
  const t = Math.min(1, Math.max(0, progress));
  return t * t * (3 - 2 * t);
}

// Look up each roll by index so the forecast is independent of the frame rate.
function roll(seed: number, index: number) {
  let n = seed ^ Math.imul(index + 1, 0x9e3779b9);
  n = Math.imul(n ^ (n >>> 16), 0x21f0aaad);
  n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
}

export class BattleWeather {
  readonly climate: Climate;
  readonly windAngle: number;
  readonly windSpeed: number;
  readonly scale: number;
  readonly offset: number;
  readonly current = conditions(0, 0, 0);
  readonly band = { x: 0, z: 0, inner: 0, outer: 1 };
  readonly quakeAt: number;
  gust = 0;
  flash = 0;
  strike?: { id: number; time: number; x: number; z: number };
  private readonly interval: number;
  private readonly odds: [Condition, number][];
  private elapsed = -1;

  constructor(
    region: Region,
    private seed: number,
    private width: number,
    private depth: number,
  ) {
    this.climate = climates[region];
    this.odds = Object.entries(this.climate.odds) as [Condition, number][];
    this.windAngle = roll(seed, 0) * Math.PI * 2;
    this.windSpeed = 0.72 + 0.8 * roll(seed, 1);
    this.scale = 0.8 + 0.65 * roll(seed, 2);
    this.offset = roll(seed, 3) * 97;
    this.interval = 85 + 55 * roll(seed, 4);
    const quakeChance = region === 'lava' ? 0.11 : region === 'mountains' ? 0.07 : 0.04;
    this.quakeAt = roll(seed, 5) < quakeChance ? 180 + 540 * roll(seed, 6) : Infinity;
    this.update(0);
  }

  private front(index: number) {
    let ticket = roll(this.seed, 10 + index) * 100;

    for (const [kind, weight] of this.odds) {
      ticket -= weight;
      if (ticket < 0) {
        const condition = conditionsByName[kind];
        return index === 0 && condition.rain > 0 && roll(this.seed, 9) < 0.6
          ? conditionsByName.cloudy
          : condition;
      }
    }

    return conditionsByName.clear;
  }

  private rainStrength(seconds: number, firstWetFront: number) {
    while (firstWetFront > 0 && this.front(firstWetFront - 1).rain > 0) firstWetFront--;
    const stormAge = seconds - firstWetFront * this.interval;
    const cycle = MAX_RAIN_SECONDS + DRY_BREAK_SECONDS;
    const phase = stormAge % cycle;
    const easingOut = smoothBlend((MAX_RAIN_SECONDS - phase) / RAIN_BLEND_SECONDS);
    const easingIn = stormAge < cycle ? 1 : smoothBlend(phase / RAIN_BLEND_SECONDS);

    return easingIn * easingOut;
  }

  private transition(seconds: number) {
    const index = Math.floor(seconds / this.interval);
    const age = seconds - index * this.interval;
    const previous = Math.max(0, index - 1);
    const from = this.front(previous),
      to = this.front(index);
    const blend = smoothBlend(age / FRONT_BLEND_SECONDS);
    const rain =
      to.rain > 0 || (from.rain > 0 && blend < 1)
        ? this.rainStrength(seconds, from.rain > 0 ? previous : index)
        : 1;
    const fromWeight = (1 - blend) * (from.rain > 0 ? rain : 1);
    const toWeight = blend * (to.rain > 0 ? rain : 1);

    return { from, to, fromWeight, toWeight, cloudyWeight: 1 - fromWeight - toWeight };
  }

  rainAt(seconds: number) {
    const { from, to, fromWeight, toWeight } = this.transition(seconds);
    return from.rain * fromWeight + to.rain * toWeight;
  }

  private bandAt(seconds: number, band = { x: 0, z: 0, inner: 0, outer: 0 }) {
    const phase = seconds / (48 + 19 * this.scale) + this.offset;
    const radius = Math.max(
      7,
      Math.min(this.width, this.depth) * (0.3 + 0.048 * Math.sin(phase * 1.7)),
    );
    band.x =
      this.width *
      (0.5 + 0.33 * Math.sin(phase * 1.31) + 0.13 * Math.sin(phase * 2.63 + this.windAngle));
    band.z =
      this.depth *
      (0.5 + 0.36 * Math.cos(phase * 1.72) + 0.1 * Math.sin(phase * 2.27 - this.windAngle));
    band.inner = radius * 0.39;
    band.outer = radius;

    return band;
  }

  localRain(x: number, z: number, seconds = this.elapsed) {
    const rain = seconds === this.elapsed ? this.current.rain : this.rainAt(seconds);
    if (rain <= 0) return 0;
    const band = seconds === this.elapsed ? this.band : this.bandAt(seconds);
    return (
      rain *
      (1 -
        smoothBlend((Math.hypot(x - band.x, z - band.z) - band.inner) / (band.outer - band.inner)))
    );
  }

  roll(index: number) {
    return roll(this.seed, index);
  }

  get tremor() {
    const age = this.elapsed - this.quakeAt;
    return smoothBlend(age / 0.38) * (1 - smoothBlend((age - 0.85) / 2.5));
  }

  update(seconds: number) {
    if (seconds === this.elapsed) return;
    this.elapsed = seconds;
    const { from, to, fromWeight, toWeight, cloudyWeight } = this.transition(seconds);

    for (const key in this.current) {
      const k = key as keyof typeof this.current;
      this.current[k] =
        from[k] * fromWeight + to[k] * toWeight + conditionsByName.cloudy[k] * cloudyWeight;
    }

    this.bandAt(seconds, this.band);
    const windPhase =
      Math.sin(seconds * 0.19 + this.offset) * Math.sin(seconds * 0.073 + this.offset);
    this.gust = Math.max(
      smoothBlend((windPhase - 0.42) / 0.58) * 0.73,
      0.85 * this.current.thunder,
      0.96 * this.current.snow,
    );

    const window = Math.floor(seconds / 16);
    this.strike = undefined;
    this.flash = 0;

    for (const id of [window, window - 1]) {
      const time = id * 16 + 2 + 12 * roll(this.seed, -20 - id * 5);
      const age = seconds - time;
      if (time < 0 || age < 0 || age > 4) continue;
      const front = this.transition(time);
      if (front.from.thunder * front.fromWeight + front.to.thunder * front.toWeight < 0.55)
        continue;

      const band = this.bandAt(time);
      const bearing = roll(this.seed, -21 - id * 5) * Math.PI * 2;
      const distance = band.outer * (0.2 + 0.6 * roll(this.seed, -22 - id * 5));
      const x = Math.max(0.5, Math.min(this.width - 0.5, band.x + Math.cos(bearing) * distance));
      const z = Math.max(0.5, Math.min(this.depth - 0.5, band.z + Math.sin(bearing) * distance));
      this.strike = { id, time, x, z };
      this.flash = 0.86 * Math.exp(-age * 15) + 0.36 * Math.exp(-Math.abs(age - 0.13) * 27);
      break;
    }
  }
}
