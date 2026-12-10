// Health bars and selection markers use screen positions from the battle camera.

import { GameButton } from './GameUI';
import { useRef, type PointerEvent } from 'react';
import { Castle, Flag, KeyRound } from 'lucide-react';
import type { useBattle } from './useBattle';

export function BattleOverlays({ battle }: { battle: ReturnType<typeof useBattle> }) {
  const { bars, shrines, bubbles, building } = battle.overlays;
  const state = new Map(battle.hud.sectors.map((sector) => [sector.id, sector]));
  const box = battle.dragBox;
  const grabbed = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);

  const startPan = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !battle.panMode || event.shiftKey) return;
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest('button');
    if (!button) return;
    button.setPointerCapture(event.pointerId);
    grabbed.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  };

  const pan = (event: PointerEvent<HTMLDivElement>) => {
    const last = grabbed.current;
    if (!event.buttons || !last || last.id !== event.pointerId) return;
    if (!last.moved && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 7) return;
    battle.scene.current?.dragView(last, { x: event.clientX, y: event.clientY });
    grabbed.current = { id: last.id, x: event.clientX, y: event.clientY, moved: true };
  };

  const position = (x: number, y: number) => ({
    transform: `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`,
  });

  return (
    <div
      className="battle-overlays"
      inert={Boolean(battle.placement)}
      onPointerDown={startPan}
      onPointerMove={pan}
      onPointerCancel={() => {
        grabbed.current = null;
      }}
      onClickCapture={(event) => {
        if (event.detail && grabbed.current?.moved) event.stopPropagation();
        grabbed.current = null;
      }}
    >
      {building && (
        <span
          className={`battle-marker battle-building-label battle-team-${building.team}`}
          style={position(building.x, building.y)}
        >
          <Castle aria-hidden="true" /> {building.name}
        </span>
      )}

      {bars.map((bar) => (
        <div
          key={bar.id}
          className={`battle-marker battle-vitals battle-team-${bar.team}`}
          style={position(bar.x, bar.y)}
        >
          {bar.isHijackable ? (
            <GameButton
              className="battle-marker-button battle-board"
              onClick={() => battle.chooseVehicle(bar.id)}
              onContextMenu={(event) => {
                event.preventDefault();
                battle.chooseVehicle(bar.id);
              }}
              title="Select infantry, then click to board"
            >
              <KeyRound /> Board <span>· Empty</span>
            </GameButton>
          ) : (
            <>
              {bar.activity && <span className="battle-bubble">{bar.activity}</span>}
              {bar.hpRatio < 1 && (
                <progress
                  className={bar.isBuilding ? 'battle-structure-health' : ''}
                  value={bar.hpRatio}
                  max={1}
                  aria-label="Health"
                />
              )}
              {bar.driverRatio !== null && bar.driverRatio < 1 && (
                <progress
                  className="battle-driver"
                  value={bar.driverRatio}
                  max={1}
                  aria-label="Crew health"
                />
              )}
            </>
          )}
        </div>
      ))}

      {shrines.map((marker) => {
        const shrine = state.get(marker.id);
        if (!shrine) return null;
        const status = shrine.contested
          ? 'Contested'
          : shrine.captureTeam
            ? `${Math.floor(shrine.captureProgress * 100)}%`
            : null;

        return (
          <div
            key={marker.id}
            className={`battle-marker battle-shrine battle-team-${shrine.team}`}
            style={position(marker.x, marker.y)}
          >
            <GameButton
              className="battle-marker-button"
              onClick={() => battle.chooseShrine(marker.id)}
              onContextMenu={(event) => {
                event.preventDefault();
                battle.chooseShrine(marker.id);
              }}
              title={
                battle.hud.squads.length
                  ? `${shrine.team === 'blue' ? 'Defend' : 'Capture'} ${shrine.name}`
                  : 'Select a squad to capture this shrine'
              }
            >
              <Flag /> {shrine.name}
              {status && (
                <b className={`battle-team-${shrine.captureTeam ?? 'neutral'}`}>{status}</b>
              )}
            </GameButton>

            {!!shrine.captureTeam && !shrine.contested && (
              <progress
                className={`battle-team-${shrine.captureTeam}`}
                value={shrine.captureProgress}
                max={1}
                aria-label={`${shrine.name} capture progress`}
              />
            )}
          </div>
        );
      })}

      {bubbles
        .filter((bubble) => bubble.team === 'blue')
        .map((bubble) => (
          <span
            key={bubble.id}
            className="battle-marker battle-bubble"
            style={position(bubble.x, bubble.y)}
          >
            {bubble.text}
          </span>
        ))}

      {box && (
        <div
          className="battle-drag"
          style={{
            left: Math.min(box.start.x, box.end.x),
            top: Math.min(box.start.y, box.end.y),
            width: Math.abs(box.start.x - box.end.x),
            height: Math.abs(box.start.y - box.end.y),
          }}
        />
      )}
    </div>
  );
}
