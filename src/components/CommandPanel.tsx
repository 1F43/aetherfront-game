// Show the orders and production options available for the current selection.

import {
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  Castle,
  ChevronUp,
  Crosshair,
  Flame,
  Hammer,
  Shield,
  Sparkles,
  Square,
  Swords,
  Truck,
  X,
} from 'lucide-react';
import { BUILDING_STATS, UNIT_STATS } from '../game/constants';
import {
  constructionPrices,
  fortify,
  recruitPrice,
  roster,
  upgradeCitadel,
  type BuildChoice,
} from '../game/economy';
import { citadels, nextCitadelTier } from '../game/citadel';
import { setFactoryProduction } from '../game/engine';
import type { UnitKind } from '../game/types';
import { GameButton } from './GameUI';
import type { useBattle } from './useBattle';

import barracks from '../assets/images/barracks.jpg';
import foundry from '../assets/images/foundry.jpg';

const unitIcons: Partial<Record<UnitKind, typeof Shield>> = {
  grunt: Swords,
  tough: Shield,
  pyro: Flame,
  sniper: Crosshair,
  laser: Sparkles,
  jeep: Truck,
};

function UnitIcon({ kind }: { kind: UnitKind }) {
  const Icon = unitIcons[kind] ?? Shield;
  return <Icon aria-hidden="true" />;
}

export type OpenCommandMenu = {
  kind: 'build' | 'forges' | 'selection';
  trigger: HTMLElement;
  point?: { x: number; y: number };
};

type SetCommandMenu = (menu: OpenCommandMenu | null) => void;

function CommandMenu({
  id,
  menu,
  title,
  detail,
  setMenu,
  children,
}: {
  id: string;
  menu: OpenCommandMenu;
  title: string;
  detail?: ReactNode;
  setMenu: SetCommandMenu;
  children?: ReactNode;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const items = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const panel = popup.current;
    if (!panel) return;

    const place = () => {
      const { width, height } = panel.getBoundingClientRect();
      const edge = parseFloat(getComputedStyle(panel).getPropertyValue('--context-gap'));
      const maxX = window.innerWidth - width - edge;
      const maxY = window.innerHeight - height - edge;
      const { point } = menu;
      const trigger = point ?? menu.trigger.getBoundingClientRect();
      let x = trigger.x;
      let y = trigger.y - height - edge;

      if (point) {
        x = point.x + edge <= maxX ? point.x + edge : point.x - width - edge;
        if (point.y + edge <= maxY) y = point.y + edge;
      }
      panel.style.setProperty('--menu-x', `${Math.max(edge, Math.min(x, maxX))}px`);
      panel.style.setProperty('--menu-y', `${Math.max(edge, Math.min(y, maxY))}px`);
    };

    const dismissOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || panel.contains(target)) return;
      if (!menu.point && menu.trigger.contains(target)) return;
      setMenu(null);
    };

    place();
    const list = items.current;
    (list?.querySelector<HTMLButtonElement>('button[role="menuitem"]:enabled') ?? panel).focus({
      preventScroll: true,
    });
    const resize = new ResizeObserver(place);
    resize.observe(panel);
    window.addEventListener('resize', place);
    document.addEventListener('pointerdown', dismissOutside, true);

    return () => {
      resize.disconnect();
      window.removeEventListener('resize', place);
      document.removeEventListener('pointerdown', dismissOutside, true);
    };
  }, [menu, setMenu]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const { key } = event;
    if (key === 'Escape' || key === 'Tab') {
      if (key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
      }
      menu.trigger.focus({ preventScroll: true });
      setMenu(null);

      return;
    }

    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    event.stopPropagation();
    const options = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:enabled'),
    );
    const focused = options.findIndex((item) => item === document.activeElement);

    if (key === 'Home' || (key === 'ArrowDown' && focused === -1)) options[0]?.focus();
    else if (key === 'End' || focused === -1) options.at(-1)?.focus();
    else
      options[(focused + (key === 'ArrowDown' ? 1 : options.length - 1)) % options.length]?.focus();
  };

  return (
    <div className="battle-context" ref={popup} tabIndex={-1} onKeyDown={onKeyDown}>
      <b className="battle-context-title" id={`${id}-title`}>
        {title}
      </b>
      {detail}
      <div
        className="battle-context-items"
        id={id}
        ref={items}
        role="menu"
        aria-labelledby={`${id}-title`}
      >
        {children}
      </div>
    </div>
  );
}

export function CommandPanel({
  battle,
  menu,
  setMenu,
}: {
  battle: ReturnType<typeof useBattle>;
  menu: OpenCommandMenu | null;
  setMenu: SetCommandMenu;
}) {
  const menuId = useId();
  const { squads, factories, building, bridge, multiplier } = battle.hud;
  const sim = battle.simRef.current;
  const hasSelection = Boolean(building || bridge || squads.length);
  const status = battle.placement ? battle.placementError : battle.notice;
  const activeMenu = menu?.kind === 'selection' && !hasSelection ? null : menu;

  const trigger = (kind: OpenCommandMenu['kind']) => {
    const expanded = activeMenu?.trigger.dataset.commandTrigger === kind;
    return {
      'data-command-trigger': kind,
      'aria-haspopup': 'menu' as const,
      'aria-expanded': expanded,
      'aria-controls': expanded ? menuId : undefined,
      onClick: (event: MouseEvent<HTMLButtonElement>) => {
        setMenu(expanded ? null : { kind, trigger: event.currentTarget });
      },
    };
  };

  const closeMenu = () => {
    activeMenu?.trigger.focus({ preventScroll: true });
    setMenu(null);
  };

  let popup: ReactNode = null;
  if (activeMenu?.kind === 'build') {
    popup = (
      <CommandMenu id={menuId} menu={activeMenu} title="Build" setMenu={setMenu}>
        {(Object.keys(constructionPrices) as BuildChoice[]).map((kind) => (
          <GameButton
            key={kind}
            role="menuitem"
            tabIndex={-1}
            disabled={sim.gold < constructionPrices[kind]}
            onClick={() => {
              battle.setDemolish(false);
              battle.setPlacement(kind);
              closeMenu();
            }}
          >
            {kind === 'bridge' ? 'Stone bridge' : BUILDING_STATS[kind].name}
            <span className="battle-menu-price">{constructionPrices[kind]} gold</span>
          </GameButton>
        ))}
      </CommandMenu>
    );
  } else if (activeMenu?.kind === 'forges') {
    popup = (
      <CommandMenu
        id={menuId}
        menu={activeMenu}
        title="Forges"
        setMenu={setMenu}
        detail={!factories.length && <p>Capture a shrine to take control of its forges.</p>}
      >
        {factories.map((forge) => (
          <GameButton
            key={forge.id}
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              battle.chooseBuilding(forge.id, true);
              setMenu({ kind: 'selection', trigger: activeMenu.trigger });
            }}
          >
            <img
              className="forge-portrait"
              alt=""
              src={forge.kind === 'vehicle_factory' ? foundry : barracks}
            />
            {BUILDING_STATS[forge.kind].name}
            {forge.construction > 0 && ' · Building'}
          </GameButton>
        ))}
      </CommandMenu>
    );
  } else if (
    activeMenu?.kind === 'selection' &&
    (bridge || (building && building.construction > 0))
  ) {
    const remaining = bridge?.remaining ?? building?.construction ?? 0;
    const title = bridge ? 'Stone bridge' : building ? BUILDING_STATS[building.kind].name : '';
    popup = (
      <CommandMenu
        id={menuId}
        menu={activeMenu}
        title={title}
        setMenu={setMenu}
        detail={
          <div className="battle-context-detail">
            <p>
              <Hammer aria-hidden="true" /> Building · {Math.ceil(remaining)}s left
            </p>
          </div>
        }
      >
        <GameButton
          role="menuitem"
          tabIndex={-1}
          onClick={() => {
            battle.cancelConstruction();
            closeMenu();
          }}
        >
          <X aria-hidden="true" /> Cancel construction
        </GameButton>
      </CommandMenu>
    );
  } else if (activeMenu?.kind === 'selection' && building) {
    const tier = building.citadelTier ?? 1;
    const next = nextCitadelTier(building);
    const title =
      building.kind === 'fort'
        ? `Citadel ${tier}/3 · ${citadels[tier].name}`
        : BUILDING_STATS[building.kind].name;

    const detail = (
      <div className="battle-context-detail">
        <p>
          <Shield aria-hidden="true" /> {Math.ceil(building.hp)} / {building.maxHp} HP
        </p>
        {building.kind === 'fort' && <p>Treasury · +{citadels[tier].income} gold/s</p>}
        {building.hp < building.maxHp && (
          <progress value={building.hp} max={building.maxHp} aria-label="Structure health" />
        )}
        {building.queue.length > 0 && (
          <p>
            {building.queue.length} queued · {UNIT_STATS[building.producing].shortName} · {(
              ((1 - building.productionProgress) * UNIT_STATS[building.producing].buildTime) /
              multiplier
            ).toFixed(1)}
            s
          </p>
        )}
      </div>
    );

    popup = (
      <CommandMenu id={menuId} menu={activeMenu} title={title} detail={detail} setMenu={setMenu}>
        {next && (
          <GameButton
            role="menuitem"
            tabIndex={-1}
            disabled={sim.gold < citadels[next].cost}
            title={`${citadels[next].hp} HP · +${citadels[next].income} gold/s`}
            onClick={() => {
              const error = upgradeCitadel(sim, building.id, 'blue', tier);
              battle.setNotice(error || `${citadels[next].name} completed`);
              battle.refresh();
              closeMenu();
            }}
          >
            Upgrade to {citadels[next].name}{' '}
            <span className="battle-menu-price">{citadels[next].cost} gold</span>
          </GameButton>
        )}

        {roster[building.kind].map((kind) => (
          <GameButton
            key={kind}
            role="menuitem"
            tabIndex={-1}
            title={UNIT_STATS[kind].description}
            aria-disabled={sim.gold < recruitPrice(kind)}
            onClick={() => {
              setFactoryProduction(sim, building.id, kind);
              battle.refresh();
            }}
          >
            <UnitIcon kind={kind} /> {UNIT_STATS[kind].shortName}
            <span className="battle-menu-price">{recruitPrice(kind)} gold</span>
          </GameButton>
        ))}

        {building.kind !== 'fort' && !building.upgraded && (
          <GameButton
            role="menuitem"
            tabIndex={-1}
            disabled={sim.gold < 65}
            onClick={() => {
              fortify(sim, building);
              battle.refresh();
              closeMenu();
            }}
          >
            <Shield aria-hidden="true" /> Fortify <span className="battle-menu-price">65 gold</span>
          </GameButton>
        )}
      </CommandMenu>
    );
  } else if (activeMenu?.kind === 'selection') {
    const detail = (
      <ul className="battle-context-detail" aria-label="Selected squads">
        {squads.slice(0, 7).map((unit) => (
          <li key={unit.id} title={UNIT_STATS[unit.kind].description}>
            <p>
              <UnitIcon kind={unit.kind} /> {UNIT_STATS[unit.kind].shortName}
            </p>
            {unit.hp < unit.maxHp && (
              <progress
                value={unit.hp}
                max={unit.maxHp}
                aria-label={`${UNIT_STATS[unit.kind].shortName} health`}
              />
            )}
          </li>
        ))}
        {squads.length > 7 && <li>+{squads.length - 7} more</li>}
      </ul>
    );

    popup = (
      <CommandMenu
        id={menuId}
        menu={activeMenu}
        title={`${squads.length} selected`}
        detail={detail}
        setMenu={setMenu}
      >
        <GameButton
          role="menuitem"
          tabIndex={-1}
          onClick={() => {
            battle.changeAttack(!battle.attack);
            closeMenu();
          }}
        >
          <Crosshair aria-hidden="true" /> {battle.attack ? 'Cancel attack-move' : 'Attack'}{' '}
          <kbd>F</kbd>
        </GameButton>

        <GameButton
          role="menuitem"
          tabIndex={-1}
          onClick={() => {
            battle.setPlacement(null);
            battle.setDemolish(!battle.demolish);
            closeMenu();
          }}
        >
          <Hammer aria-hidden="true" /> {battle.demolish ? 'Cancel demolition' : 'Demolish'}
        </GameButton>

        <GameButton
          role="menuitem"
          tabIndex={-1}
          onClick={() => {
            battle.stop();
            closeMenu();
          }}
        >
          <Square aria-hidden="true" /> Hold <kbd>H</kbd>
        </GameButton>
      </CommandMenu>
    );
  }

  return (
    <section className="battle-command battle-panel" aria-label="Commands">
      <div className="battle-command-actions">
        <GameButton {...trigger('build')}>
          <Hammer aria-hidden="true" /> Build <ChevronUp aria-hidden="true" />
        </GameButton>
        <GameButton {...trigger('forges')}>
          <Castle aria-hidden="true" /> Forges <ChevronUp aria-hidden="true" />
        </GameButton>
        <GameButton {...trigger('selection')} disabled={!hasSelection}>
          Selection <ChevronUp aria-hidden="true" />
        </GameButton>
        {battle.placement && (
          <GameButton onClick={() => battle.setPlacement(null)}>Cancel placement</GameButton>
        )}
      </div>
      <p className="battle-command-status" role="status">
        {status}
      </p>
      {popup}
    </section>
  );
}
