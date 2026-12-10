// Let the player pick a battle and difficulty before starting a match.

import { GameButton } from './GameUI';
import { useState } from 'react';
import {
  Check,
  ChevronRight,
  Compass,
  Flame,
  MountainSnow,
  Trees,
  Castle,
  Play,
} from 'lucide-react';
import banner from '../assets/images/campaign-banner.jpg';
import { BIOME_THEMES } from '../game/constants';
import { DIFFICULTIES, DIFFICULTY_LEVELS } from '../game/difficulty';
import { generateRealm, regions, regionFor, sizes } from '../game/generateRealm';
import type { LevelData } from '../game/types';
import { climates } from '../game/weather';
import './title.css';

const realmIcons = { desert: Trees, volcanic: Flame, arctic: MountainSnow, industrial: Castle };

interface TitleScreenProps {
  campaignLevels: LevelData[];
  completedLevelIds: string[];
  onPlayLevel: (level: LevelData) => void;
}

export function TitleScreen({ campaignLevels, completedLevelIds, onPlayLevel }: TitleScreenProps) {
  const [selected, select] = useState(campaignLevels[0]);
  const [difficulty, setDifficulty] = useState(campaignLevels[0].aiDifficulty);
  const [region, setRegion] = useState(regionFor(selected));
  const [size, setSize] = useState(sizes.Standard);

  const choose = (level: LevelData) => {
    select(level);
    setRegion(regionFor(level));
    setDifficulty(level.aiDifficulty);
  };

  const launch = () => {
    const level = { ...selected, aiDifficulty: difficulty };
    onPlayLevel(generateRealm(level, region, size));
  };

  return (
    <main className="front">
      <img className="front-art" src={banner} alt="" />
      <div className="front-shade" />

      <div className="front-content">
        <header className="front-header">
          <span className="front-brand">
            <Compass /> Campaign
          </span>
        </header>

        <div className="front-intro">
          <h1>Aetherfront</h1>
          <p>Capture shrines, claim abandoned armor, and break the Crimson Citadel.</p>
        </div>

        <div className="front-setup">
          <section className="front-panel" aria-label="Battlefields">
            <h2>Battlefields</h2>

            <div className="front-map-list">
              {campaignLevels.map((level) => {
                const RealmIcon = realmIcons[level.biome];
                return (
                  <GameButton
                    key={level.id}
                    className="front-map"
                    aria-pressed={selected.id === level.id}
                    onClick={() => choose(level)}
                  >
                    <i className={`realm-seal seal-${level.biome}`}>
                      <RealmIcon />
                    </i>
                    <span>
                      <b>{level.name}</b>
                      <span>
                        {level.subtitle} · {BIOME_THEMES[level.biome].name}
                      </span>
                    </span>
                    {completedLevelIds.includes(level.id) ? (
                      <Check aria-label="Completed" />
                    ) : (
                      <ChevronRight aria-hidden="true" />
                    )}
                  </GameButton>
                );
              })}
            </div>
          </section>

          <section className="front-panel front-briefing" aria-label="Battle setup">
            <div className="briefing-art">
              <h2>{regions[region]}</h2>
            </div>
            <p aria-live="polite">{climates[region].description}</p>
            <p>
              Your citadel earns gold. Claim inhabited villages for their income. Build an army and
              break the Crimson Citadel.
            </p>

            <fieldset>
              <legend>Difficulty</legend>
              <div className="front-difficulties">
                {DIFFICULTY_LEVELS.map((key) => (
                  <label key={key}>
                    <input
                      type="radio"
                      name="difficulty"
                      value={key}
                      checked={difficulty === key}
                      onChange={() => setDifficulty(key)}
                    />
                    <span>{DIFFICULTIES[key].label}</span>
                  </label>
                ))}
              </div>
              <p aria-live="polite">{DIFFICULTIES[difficulty].description}</p>
            </fieldset>

            <fieldset>
              <legend>Landscape</legend>
              <div className="front-difficulties">
                {(Object.keys(regions) as (keyof typeof regions)[]).map((key) => (
                  <label key={key}>
                    <input
                      type="radio"
                      name="region"
                      checked={region === key}
                      onChange={() => setRegion(key)}
                    />
                    <span>{regions[key]}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend>Map size</legend>
              <div className="front-difficulties">
                {Object.entries(sizes).map(([name, value]) => (
                  <label key={name}>
                    <input
                      type="radio"
                      name="size"
                      checked={size === value}
                      onChange={() => setSize(value)}
                    />
                    <span>{name}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <GameButton className="front-launch" onClick={launch}>
              <Play /> Start battle
            </GameButton>
          </section>
        </div>
      </div>
    </main>
  );
}
