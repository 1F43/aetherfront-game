// Loading progress for the battle view, including the wait for the first frame.

import { Compass, Feather } from 'lucide-react';
import type { LevelData } from '../game/types';
import { GameButton } from './GameUI';
import './loading.css';

export interface LoadProgress {
  loaded: number;
  total: number;
}

export function LoadingScreen({
  level,
  progress,
  onExit,
}: {
  level?: LevelData;
  progress?: LoadProgress;
  onExit?: () => void;
}) {
  const count = progress?.loaded ?? 0;
  const total = progress?.total ?? 0;
  const status = total
    ? count < total
      ? 'Gathering scenery'
      : 'Preparing the first view'
    : 'Preparing the battlefield';

  return (
    <section className="loading-screen" aria-label={status} aria-busy="true">
      <div className="loading-painting" aria-hidden="true" />
      <div className="loading-mist" aria-hidden="true" />

      <div className="loading-content">
        <div className="loading-crest" aria-hidden="true">
          <Compass />
        </div>
        <h1>{level?.name ?? 'Aetherfront'}</h1>
        {level && <p className="loading-brief">{level.briefing}</p>}
        <div className="loading-status">
          <Feather aria-hidden="true" />
          <span role="status">{status}</span>
          {!!total && (
            <span className="loading-count">
              {count} / {total}
            </span>
          )}
        </div>
        <progress aria-label="Scenery loaded" value={total ? count : undefined} max={total || 1} />
        <p className="loading-tip">Drag the ground to look around. Shift-drag selects squads.</p>
        {onExit && (
          <GameButton className="loading-exit" onClick={onExit}>
            Return to campaign
          </GameButton>
        )}
      </div>
    </section>
  );
}
