// Campaign progress and transitions between the menu and each battle.

import { lazy, Suspense, useCallback, useState } from 'react';
import { GameUI } from './components/GameUI';
import { LoadingScreen } from './components/LoadingScreen';
import { TitleScreen } from './components/TitleScreen';
import { CAMPAIGN_LEVELS, loadCompletedLevels, markLevelCompleted } from './game/levels';
import { generateRealm, regionFor, regions, sizes } from './game/generateRealm';
import { LevelData } from './game/types';

const GameView = lazy(() =>
  import('./components/GameView').then((module) => ({ default: module.GameView })),
);

export default function App() {
  return (
    <GameUI>
      <GameApp />
    </GameUI>
  );
}

type ScreenState =
  { view: 'menu' } | { view: 'playing'; level: LevelData; matchKey: number; showFalls?: boolean };

function GameApp() {
  const [screen, setScreen] = useState<ScreenState>(() => {
    const landmark = new URLSearchParams(window.location.search).get('cascade');
    const region = Object.keys(regions).find(
      (key): key is keyof typeof regions => key === landmark,
    );
    if (!region) return { view: 'menu' };
    const base = CAMPAIGN_LEVELS.find((level) => regionFor(level) === region) ?? CAMPAIGN_LEVELS[0];

    const level = generateRealm(
      { ...base, id: 'cascade-' + region, isCustom: true },
      region,
      sizes.Standard,
      19438,
    );

    return { view: 'playing', level, matchKey: 0, showFalls: true };
  });

  const [completedIds, setCompletedIds] = useState<string[]>(() => loadCompletedLevels());

  const handleVictory = useCallback(
    (levelId: string) => setCompletedIds(markLevelCompleted(levelId)),
    [],
  );

  if (screen.view === 'playing') {
    const campaignIdx = CAMPAIGN_LEVELS.findIndex((l) => l.id === screen.level.id);
    const nextCampaignLevel =
      campaignIdx >= 0 && campaignIdx + 1 < CAMPAIGN_LEVELS.length
        ? CAMPAIGN_LEVELS[campaignIdx + 1]
        : undefined;

    return (
      <Suspense fallback={<LoadingScreen level={screen.level} />}>
        <GameView
          key={screen.matchKey}
          level={screen.level}
          showFalls={screen.showFalls}
          onExitToMenu={() => setScreen({ view: 'menu' })}
          onVictory={handleVictory}
          onRandomizeReplay={() =>
            setScreen({
              view: 'playing',
              level: generateRealm(screen.level),
              matchKey: Date.now(),
            })
          }
          onNextLevel={
            nextCampaignLevel
              ? () => {
                  const next = { ...nextCampaignLevel, aiDifficulty: screen.level.aiDifficulty };
                  setScreen({
                    view: 'playing',
                    level: generateRealm(next, regionFor(next), screen.level.width),
                    matchKey: Date.now(),
                  });
                }
              : undefined
          }
        />
      </Suspense>
    );
  }

  return (
    <TitleScreen
      campaignLevels={CAMPAIGN_LEVELS}
      completedLevelIds={completedIds}
      onPlayLevel={(lvl) => setScreen({ view: 'playing', level: lvl, matchKey: Date.now() })}
    />
  );
}
