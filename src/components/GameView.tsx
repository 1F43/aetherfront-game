// Lay out the battlefield, its controls and the panels that appear during a match.

import { LoadingScreen } from './LoadingScreen';
import { GameButton } from './GameUI';
import { useState } from 'react';
import {
  ArrowLeft,
  CircleHelp,
  Crosshair,
  Flag,
  BoxSelect,
  Maximize,
  Pause,
  PencilLine,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DIFFICULTIES } from '../game/difficulty';
import { incomeRates } from '../game/citadel';
import type { LevelData } from '../game/types';
import { BattleOverlays } from './BattleOverlays';
import { CommandPanel, type OpenCommandMenu } from './CommandPanel';
import { useBattle } from './useBattle';
import './battle.css';

interface GameViewProps {
  level: LevelData;
  showFalls?: boolean;
  onExitToMenu: () => void;
  onVictory: (levelId: string) => void;
  onRandomizeReplay?: () => void;
  onNextLevel?: () => void;
}

function clock(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

export function GameView(props: GameViewProps) {
  const [attempt, setAttempt] = useState(0);
  return <Battle key={attempt} {...props} restart={() => setAttempt((value) => value + 1)} />;
}

function Battle({
  level,
  showFalls,
  onExitToMenu,
  onVictory,
  onRandomizeReplay,
  onNextLevel,
  restart,
}: GameViewProps & { restart: () => void }) {
  const [commandMenu, setCommandMenu] = useState<OpenCommandMenu | null>(null);
  const battle = useBattle(
    level,
    onVictory,
    (trigger, point) => {
      setCommandMenu({ kind: 'selection', trigger, point });
    },
    showFalls,
  );

  const { hud, scene } = battle;
  const blue = hud.sectors.filter((sector) => sector.team === 'blue').length;
  const red = hud.sectors.filter((sector) => sector.team === 'red').length;
  const total = hud.sectors.length;
  const objective = hud.sectors.find((sector) => sector.captureTeam === 'blue' || sector.contested);
  const start = hud.sectors.find((sector) => sector.team === 'blue');

  const nextShrine = hud.sectors
    .filter((sector) => sector.team === 'neutral')
    .sort((a, b) => {
      if (!start) return 0;
      return (
        Math.hypot(a.flagX - start.flagX, a.flagY - start.flagY) -
        Math.hypot(b.flagX - start.flagX, b.flagY - start.flagY)
      );
    })[0];

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  return (
    <>
      {battle.loading && !battle.error && (
        <LoadingScreen level={level} progress={battle.loading} onExit={onExitToMenu} />
      )}
      <main className="battle" inert={Boolean(battle.loading && !battle.error)}>
        <div
          ref={battle.mount}
          tabIndex={0}
          aria-label="Battlefield"
          className={`battle-field ${battle.placement || battle.attack ? 'battle-field-attack' : battle.panMode ? 'battle-field-pan' : ''}`}
          {...battle.battlefieldEvents}
          onWheel={(event) => scene.current?.adjustZoom(event.deltaY > 0 ? 1.1 : 0.91)}
          onContextMenu={(event) => event.preventDefault()}
        />

        <BattleOverlays battle={battle} />

        <header className="battle-top">
          <section className="battle-mission battle-panel" aria-label="Mission">
            <div className="battle-eyebrow">
              {DIFFICULTIES[level.aiDifficulty].label} · {
                level.isCustom ? 'Custom map' : 'Campaign'
              }
            </div>
            <h1>{level.name}</h1>
            <p>
              <Crosshair aria-hidden="true" /> Destroy the Crimson Citadel
            </p>
          </section>

          <section className="battle-score battle-panel" aria-label="Territory scoreboard">
            <div className="battle-score-top">
              <span className="battle-blue">
                <Flag aria-hidden="true" /> <b>{blue}</b>
              </span>
              <time>{clock(hud.stats.elapsedTime)}</time>
              <span className="battle-red">
                <b>{red}</b> <Flag aria-hidden="true" />
              </span>
            </div>
            <div
              className="battle-territory"
              aria-label={`${blue} Sapphire, ${total - blue - red} neutral, ${red} Crimson shrines`}
            >
              <span className="territory-blue" style={{ flexGrow: blue }} />
              <span className="territory-neutral" style={{ flexGrow: total - blue - red }} />
              <span className="territory-red" style={{ flexGrow: red }} />
            </div>
          </section>

          <section className="battle-tools battle-panel" aria-label="Match controls">
            <GameButton
              aria-pressed={!battle.panMode}
              aria-keyshortcuts="V"
              onClick={() => battle.setPanMode(!battle.panMode)}
              title="Toggle box selection (V)"
            >
              <BoxSelect /> Select <kbd>V</kbd>
            </GameButton>

            <GameButton
              className="battle-icon"
              onClick={battle.togglePause}
              aria-label={battle.paused ? 'Resume' : 'Pause'}
              title={battle.paused ? 'Resume (Space)' : 'Pause (Space)'}
            >
              {battle.paused ? <Play /> : <Pause />}
            </GameButton>

            <GameButton
              className="battle-icon"
              onClick={battle.toggleMute}
              aria-label={battle.muted ? 'Unmute' : 'Mute'}
              title={battle.muted ? 'Unmute' : 'Mute'}
            >
              {battle.muted ? <VolumeX /> : <Volume2 />}
            </GameButton>

            <GameButton
              className="battle-icon"
              onClick={battle.togglePencil}
              aria-label="Colored pencil filter"
              aria-pressed={battle.pencilEnabled}
              title={battle.pencilEnabled ? 'Turn colored pencil off' : 'Turn colored pencil on'}
            >
              <PencilLine />
            </GameButton>

            <GameButton
              className="battle-icon battle-fullscreen"
              onClick={toggleFullscreen}
              aria-label="Toggle fullscreen"
              title="Toggle fullscreen"
            >
              <Maximize />
            </GameButton>

            <GameButton
              className="battle-icon"
              onClick={() => battle.openHelp(true)}
              aria-label="Controls"
              title="Controls"
            >
              <CircleHelp />
            </GameButton>

            <GameButton
              className="battle-icon"
              onClick={onExitToMenu}
              aria-label="Main menu"
              title="Main menu"
            >
              <ArrowLeft />
            </GameButton>
          </section>
        </header>

        {battle.paused && (
          <div className="battle-paused battle-panel">Paused · Space to resume</div>
        )}

        <footer className="battle-bottom">
          <section className="battle-map" aria-label="Tactical map">
            <div className="map-compass">
              <canvas
                ref={battle.minimap}
                width={512}
                height={512}
                {...battle.minimapEvents}
                title="Click or drag to move the camera"
                aria-label="Tactical map, north up"
              />
              <span className="compass-north" aria-hidden="true">
                N
              </span>
            </div>
          </section>

          <CommandPanel
            battle={battle}
            menu={battle.help || battle.error || hud.winner ? null : commandMenu}
            setMenu={setCommandMenu}
          />

          <section className="battle-objective battle-panel" aria-label="Field report">
            <div className="battle-objective-heading">
              <b>Field Report</b>
              <span>
                {Math.floor(battle.simRef.current.gold)} gold · +
                {incomeRates(battle.simRef.current).blue}/s
              </span>
            </div>

            {objective ? (
              <div className="battle-report">
                <GameButton
                  onClick={() =>
                    scene.current?.setTargetSimCoords(objective.flagX, objective.flagY)
                  }
                >
                  {objective.name} · {objective.contested
                    ? 'Contested'
                    : `Capturing ${Math.floor(objective.captureProgress * 100)}%`}
                </GameButton>
                {!objective.contested && (
                  <progress
                    value={objective.captureProgress}
                    max={1}
                    aria-label="Capture progress"
                  />
                )}
              </div>
            ) : (
              <div className="battle-report">
                {nextShrine && (
                  <GameButton onClick={() => battle.chooseShrine(nextShrine.id)}>
                    <Flag /> {nextShrine.name}
                  </GameButton>
                )}
                <p className="battle-radio">{hud.radio?.text ?? level.briefing}</p>
              </div>
            )}
          </section>
        </footer>

        {battle.help && (
          <div className="battle-modal-layer">
            <section
              className="battle-modal battle-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="battle-controls-title"
            >
              <h2 id="battle-controls-title">Battlefield Controls</h2>

              <dl>
                <div>
                  <dt>Click / drag</dt>
                  <dd>
                    Click a squad to select it. Drag the terrain to look around. Shift-drag adds
                    several squads, or press V to toggle box selection.
                  </dd>
                </div>

                <div>
                  <dt>Right-click</dt>
                  <dd>Move, attack, capture a shrine, or set a selected forge’s rally point.</dd>
                </div>

                <div>
                  <dt>Shrines and empty vehicles</dt>
                  <dd>
                    Click a shrine with squads selected. Click a vehicle’s Board marker with
                    infantry selected.
                  </dd>
                </div>

                <div>
                  <dt>F / H / Space</dt>
                  <dd>
                    Press F and click a target, including your own structure, or open ground to
                    attack-move. H holds position. Space pauses.
                  </dd>
                </div>

                <div>
                  <dt>WASD / arrows</dt>
                  <dd>
                    Pan the camera. Hold Shift to pan faster, or Shift + middle-drag to pan with the
                    mouse. Scroll to zoom.
                  </dd>
                </div>

                <div>
                  <dt>Middle mouse drag</dt>
                  <dd>
                    Drag sideways to rotate or vertically to tilt. Q and E also rotate. Press R to
                    reset both angles.
                  </dd>
                </div>
              </dl>

              <GameButton
                className="battle-primary"
                onClick={() => battle.openHelp(false)}
                autoFocus
              >
                Return to battlefield
              </GameButton>
            </section>
          </div>
        )}

        {(battle.error || hud.winner) && (
          <div className="battle-modal-layer">
            <section
              className="battle-modal battle-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="battle-result-title"
            >
              <h2 id="battle-result-title">
                {battle.error
                  ? 'Graphics Unavailable'
                  : hud.winner === 'blue'
                    ? 'Sapphire Victory'
                    : 'Citadel Lost'}
              </h2>

              {battle.error ? (
                <p>{battle.error}</p>
              ) : (
                <div className="battle-stats">
                  <span>
                    Time <b>{clock(hud.stats.elapsedTime)}</b>
                  </span>
                  <span>
                    Shrines <b>{hud.stats.sectorsCaptured}</b>
                  </span>
                  <span>
                    Built <b>{hud.stats.blueUnitsBuilt}</b>
                  </span>
                  <span>
                    Boarded <b>{hud.stats.vehiclesHijacked}</b>
                  </span>
                </div>
              )}

              <div className="battle-modal-buttons">
                {hud.winner === 'blue' && onNextLevel && (
                  <GameButton className="battle-primary" onClick={onNextLevel}>
                    Next Realm
                  </GameButton>
                )}
                <GameButton onClick={battle.error ? restart : onRandomizeReplay}>
                  <RotateCcw /> {battle.error ? 'Restart Battlefield' : 'Replay'}
                </GameButton>
                <GameButton onClick={onExitToMenu}>Main Menu</GameButton>
              </div>
            </section>
          </div>
        )}
      </main>
    </>
  );
}
