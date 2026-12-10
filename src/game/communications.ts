// Radio traffic and squad chatter have separate limits on repeated lines.

import type { GameSimulation, RadioMessage, UnitEntity } from './types';

export function randItem<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function pushRadio(
  sim: GameSimulation,
  speaker: string,
  text: string,
  tone: RadioMessage['tone'] = 'info',
) {
  const recent = sim.radioLog.find((message) => message.text === text);
  if (recent && sim.stats.elapsedTime - recent.timestamp < 20) return;
  if (
    tone === 'cheeky' &&
    sim.radioLog.some((message) => sim.stats.elapsedTime - message.timestamp < 6)
  )
    return;

  const msg: RadioMessage = {
    id: `rad_${sim.nextEntityId++}`,
    speaker,
    text,
    tone,
    timestamp: sim.stats.elapsedTime,
  };

  sim.radioLog = [msg, ...sim.radioLog].slice(0, 14);
}

export function squadLine(sim: GameSimulation, unit: UnitEntity, lines: string[], quiet = false) {
  if (unit.team !== 'blue' || sim.stats.elapsedTime < sim.nextSpeechAt) return;
  const fresh = lines.filter((line) => !sim.recentSpeech.includes(line));
  const line = fresh.length
    ? randItem(fresh)
    : lines.reduce((a, b) => (sim.recentSpeech.indexOf(a) > sim.recentSpeech.indexOf(b) ? a : b));
  sim.recentSpeech = [line, ...sim.recentSpeech.filter((item) => item !== line)].slice(0, 16);
  unit.bubbleText = line;
  unit.bubbleTimer = 2.8;
  sim.nextSpeechAt = sim.stats.elapsedTime + (quiet ? 22 : 9);
}
