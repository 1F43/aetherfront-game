// Browser input, simulation ticks and HUD updates run on different schedules.

import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { cancelStructure, roster, placeStructure, type BuildChoice } from '../game/economy';
import { bridgeSiteAt, cancelBridge, type BridgeSite } from '../game/bridges';
import { sound } from '../game/audio';
import { issueOrder, selectedSquads } from '../game/battleCommands';
import { UNIT_STATS } from '../game/constants';
import {
  createSimulation,
  getProductionSpeedMultiplier,
  stepSimulation,
  stopUnits,
} from '../game/engine';
import { mapProjection, renderMinimap } from '../game/minimap';
import { BattleScene } from '../game/three/BattleScene';
import type { OverlayProjection } from '../game/three/BattleScene';
import type { BattleTarget } from '../game/three/picking';
import type { GameSimulation, LevelData } from '../game/types';

type Point = { x: number; y: number };
type DragBox = { start: Point; end: Point };
const STEP = 1 / 60;
const CLICK_SLOP = 7;
const PENCIL_PREFERENCE = 'aetherfront.coloredPencil';

const cameraKeys: Record<string, [number, number]> = {
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
};

function snapshot(sim: GameSimulation, buildingId: string | null, bridge: BridgeSite | null) {
  return {
    squads: selectedSquads(sim).map((unit) => ({ ...unit })),
    building: sim.buildings.find((item) => item.id === buildingId && item.team === 'blue') ?? null,
    bridge,
    factories: sim.buildings.filter((item) => item.team === 'blue' && roster[item.kind].length > 0),
    sectors: sim.sectors.map((sector) => ({ ...sector })),
    multiplier: getProductionSpeedMultiplier(sim, 'blue'),
    stats: { ...sim.stats },
    radio: sim.radioLog[0],
    winner: sim.winner,
  };
}

export function useBattle(
  level: LevelData,
  onVictory: (id: string) => void,
  onInspect: (trigger: HTMLElement, point: Point) => void,
  showFalls = false,
) {
  const mount = useRef<HTMLDivElement>(null);
  const minimap = useRef<HTMLCanvasElement>(null);
  const scene = useRef<BattleScene | null>(null);
  const [simRef] = useState(() => ({ current: createSimulation(level) }));
  const selected = useRef<string | null>(null);
  const selectedBridge = useRef<BridgeSite | null>(null);
  const keys = useRef(new Set<string>());

  const gesture = useRef<{
    id: number;
    button: number;
    mode: 'pan' | 'rotate' | 'default';
    moved: boolean;
    start: Point;
    last: Point;
  } | null>(null);

  const edge = useRef({ x: 0, y: 0 });
  const [demolish, setDemolish] = useState(false);
  const [placement, updatePlacement] = useState<BuildChoice | null>(null);
  const placementMode = useRef<BuildChoice | null>(null);
  const [placementError, setPlacementError] = useState('');
  const [panMode, setPanMode] = useState(true);
  const pointer = useRef<Point | null>(null);
  const minimapDrag = useRef<number | null>(null);

  const [pencilEnabled, setPencilEnabled] = useState(() => {
    try {
      return localStorage.getItem(PENCIL_PREFERENCE) !== 'off';
    } catch {
      return true;
    }
  });

  const settings = useRef({ paused: showFalls, help: false, attack: false, pencilEnabled });
  const [hud, setHud] = useState(() => snapshot(simRef.current, null, null));
  const [overlays, setOverlays] = useState<OverlayProjection>({
    building: null,
    bars: [],
    bubbles: [],
    shrines: [],
  });

  const [dragBox, setDragBox] = useState<DragBox | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState<{ loaded: number; total: number } | null>({
    loaded: 0,
    total: 0,
  });
  const ready = useRef(false);
  const [paused, setPaused] = useState(showFalls);
  const [help, setHelp] = useState(false);
  const [attack, setAttack] = useState(false);
  const [muted, setMuted] = useState(sound.muted);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const refresh = () => {
    const sim = simRef.current;
    if (selectedBridge.current && !sim.bridgeSites.includes(selectedBridge.current))
      selectedBridge.current = null;
    setHud(snapshot(sim, selected.current, selectedBridge.current));
  };

  const setPlacement = (kind: BuildChoice | null) => {
    placementMode.current = kind;
    updatePlacement(kind);
    setPlacementError('');
    if (kind) {
      changeAttack(false);
      setNotice('');
    }
  };

  const togglePause = () => {
    settings.current.paused = !settings.current.paused;
    setPaused(settings.current.paused);
  };

  const openHelp = (value: boolean) => {
    settings.current.help = value;
    setHelp(value);
    keys.current.clear();
  };

  const changeAttack = (value: boolean) => {
    settings.current.attack = value;
    setAttack(value);
  };

  const togglePencil = () => {
    const enabled = !settings.current.pencilEnabled;
    settings.current.pencilEnabled = enabled;
    if (scene.current) scene.current.pencilEnabled = enabled;
    setPencilEnabled(enabled);

    try {
      localStorage.setItem(PENCIL_PREFERENCE, enabled ? 'on' : 'off');
    } catch {
      /* Storage can be unavailable in private sessions. */
    }
  };

  const toggleMute = () => {
    sound.muted = !sound.muted;
    setMuted(sound.muted);
  };

  const stop = () => {
    stopUnits(
      simRef.current,
      selectedSquads(simRef.current).map((u) => u.id),
    );
    changeAttack(false);
    setNotice('Squads holding position');
  };

  useEffect(() => {
    const container = mount.current;
    if (!container) return;
    let teardown: (() => void) | undefined;

    // Give the loading screen a chance to paint before creating the WebGL scene.
    let setupFrame = requestAnimationFrame(() => {
      setupFrame = requestAnimationFrame(() => {
        teardown = setup();
      });
    });

    function setup() {
      if (!container) return;
      let battlefield: BattleScene;

      try {
        battlefield = new BattleScene(container, simRef.current);
        battlefield.pencilEnabled = settings.current.pencilEnabled;
        if (showFalls && level.waterfalls?.length) battlefield.focusCascade(level.waterfalls[0]);
      } catch {
        setError('The battlefield could not start. WebGL 2 graphics are required.');
        return;
      }

      scene.current = battlefield;
      const canvas = battlefield.getDomElement();
      let frame = 0;
      let active = true;
      let contextLost = false;
      let time = performance.now();
      let accumulator = 0;
      let hudTime = 0;
      let lastRender = time;
      let victoryReported = false;
      let atlas: HTMLCanvasElement | undefined;
      let atlasStamp = -1;
      const miniContext = minimap.current?.getContext('2d');

      const onLost = (event: Event) => {
        event.preventDefault();
        contextLost = true;
        setError('The graphics connection was interrupted. Restart the battlefield to reconnect.');
      };

      const trackPointer = (event: globalThis.PointerEvent) => {
        const target = event.target;
        pointer.current =
          (event.pointerType !== 'touch' ||
            (placementMode.current && gesture.current?.id === event.pointerId)) &&
          (!gesture.current || placementMode.current) &&
          target instanceof Element &&
          (container.contains(target) || target.closest('.battle-marker'))
            ? { x: event.clientX, y: event.clientY }
            : null;
      };

      const clearPointer = () => {
        pointer.current = null;
      };

      window.addEventListener('pointermove', trackPointer);
      document.documentElement.addEventListener('pointerleave', clearPointer);
      const resize = new ResizeObserver(() => battlefield.resize());
      resize.observe(container);
      canvas.addEventListener('webglcontextlost', onLost);

      const tick = (now: number) => {
        if (!active || contextLost) return;
        frame = requestAnimationFrame(tick);
        const sim = simRef.current;
        const dt = Math.min(0.12, (now - time) / 1000);
        time = now;
        const assets = battlefield.loadStatus;

        if (!assets.ready) {
          setLoading((previous) =>
            previous?.loaded === assets.loaded && previous.total === assets.total
              ? previous
              : { loaded: assets.loaded, total: assets.total },
          );

          return;
        }

        const held = keys.current;
        if (!settings.current.help && !sim.winner && !document.hidden) {
          const turn = Number(held.has('KeyE')) - Number(held.has('KeyQ'));
          if (turn) battlefield.rotateView(turn * 1.8 * dt);
        }
        const rate =
          battlefield.targetDist *
          dt *
          (held.has('ShiftLeft') || held.has('ShiftRight') ? 1.9 : 0.95);
        const drift =
          settings.current.help || sim.winner || gesture.current || document.hidden
            ? { x: 0, y: 0 }
            : edge.current;

        battlefield.panTarget(
          rate *
            (drift.x +
              Number(held.has('ArrowRight') || held.has('KeyD')) -
              Number(held.has('ArrowLeft') || held.has('KeyA'))),
          rate *
            (drift.y +
              Number(held.has('ArrowDown') || held.has('KeyS')) -
              Number(held.has('ArrowUp') || held.has('KeyW'))),
        );

        if (
          ready.current &&
          !settings.current.paused &&
          !settings.current.help &&
          !document.hidden
        ) {
          // Carry the fraction of a tick into the next frame.
          accumulator += dt;
          while (accumulator >= STEP) {
            stepSimulation(sim, STEP);
            accumulator -= STEP;
          }
        }

        if (sim.winner === 'blue' && !victoryReported) {
          victoryReported = true;
          onVictory(level.id);
        }

        if (
          selected.current &&
          !sim.buildings.some((b) => b.id === selected.current && b.team === 'blue')
        )
          selected.current = null;

        // Refresh the HUD ten times a second to keep React out of most frames.
        hudTime += dt;

        if (hudTime >= 0.1) {
          hudTime = 0;
          refresh();
          const mini = minimap.current;
          if (mini && miniContext) {
            const stamp = battlefield.terrainStamp();
            if (!atlas || stamp !== atlasStamp) {
              atlas = battlefield.photographTerrain(mini.width);
              atlasStamp = stamp;
            }
            renderMinimap(miniContext, sim, battlefield.getMinimapCameraBounds(), atlas);
          }
        }

        const kind = placementMode.current;
        const cursor = pointer.current;
        const preview =
          kind && cursor && !settings.current.help && !sim.winner && !gesture.current?.moved
            ? { kind, ...cursor }
            : null;

        const placementError = battlefield.syncAndRender(
          sim,
          selected.current,
          Math.min(0.12, (now - lastRender) / 1000),
          now / 1000,
          preview,
        );

        if (kind) setPlacementError(placementError);
        lastRender = now;
        if (!ready.current && (atlas || !miniContext)) {
          ready.current = true;
          setLoading(null);
        }

        const overlay = battlefield.getProjectedOverlays(sim, kind ? null : cursor);
        if (
          overlay.building ||
          overlay.bars.length ||
          overlay.shrines.length ||
          overlay.bubbles.length
        ) {
          setOverlays(overlay);
        } else {
          setOverlays((previous) =>
            previous.building ||
            previous.bars.length ||
            previous.shrines.length ||
            previous.bubbles.length
              ? overlay
              : previous,
          );
        }
      };

      frame = requestAnimationFrame(tick);
      return () => {
        active = false;
        cancelAnimationFrame(frame);
        resize.disconnect();
        window.removeEventListener('pointermove', trackPointer);
        document.documentElement.removeEventListener('pointerleave', clearPointer);
        canvas.removeEventListener('webglcontextlost', onLost);
        battlefield.dispose();
        scene.current = null;
      };
    }

    return () => {
      cancelAnimationFrame(setupFrame);
      ready.current = false;
      teardown?.();
    };
  }, [level, onVictory, showFalls]);

  useEffect(() => {
    const clear = () => {
      edge.current = { x: 0, y: 0 };
      pointer.current = null;
      keys.current.clear();
      gesture.current = null;
      setDragBox(null);
    };

    const keydown = (event: KeyboardEvent) => {
      if (!ready.current) return;
      const { code } = event;
      if (code === 'Escape') {
        setPlacement(null);
        setDemolish(false);
        if (settings.current.help) openHelp(false);
        else if (settings.current.attack) changeAttack(false);

        return;
      }

      if (
        settings.current.help ||
        (event.target instanceof HTMLElement &&
          event.target.closest('input,textarea,select,[contenteditable]'))
      )
        return;

      if (event.target instanceof HTMLElement && event.target.closest('button') && code === 'Space')
        return;
      const rotationKey = code === 'KeyQ' || code === 'KeyE' || code === 'KeyR';
      if (rotationKey && (event.altKey || event.ctrlKey || event.metaKey || simRef.current.winner))
        return;
      if (code.startsWith('Arrow') || code === 'Space') event.preventDefault();
      keys.current.add(code);
      if (event.repeat) return;

      const direction = cameraKeys[code];
      const view = scene.current;
      if (view && rotationKey) {
        if (code === 'KeyR') view.resetViewAngles();
        else if (!(keys.current.has('KeyQ') && keys.current.has('KeyE')))
          view.rotateView(code === 'KeyQ' ? -0.16 : 0.16);
      }

      if (direction && view) {
        const tap = view.targetDist * (event.shiftKey ? 0.09 : 0.045);
        view.panTarget(direction[0] * tap, direction[1] * tap);
      }
      if (code === 'Space') togglePause();
      if (code === 'KeyV') setPanMode((value) => !value);
      if (code === 'KeyF' && selectedSquads(simRef.current).length)
        changeAttack(!settings.current.attack);
      if (code === 'KeyH' && selectedSquads(simRef.current).length) stop();
    };

    const keyup = (event: KeyboardEvent) => keys.current.delete(event.code);
    window.addEventListener('blur', clear);
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);

    return () => {
      window.removeEventListener('blur', clear);
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
    };
  }, []);

  const command = (target: BattleTarget, attack = settings.current.attack) => {
    if (simRef.current.winner) return;
    sound.unlock();
    const result = issueOrder(simRef.current, selected.current, target, attack);
    setNotice(result.message);
    if (result.sent) changeAttack(false);
    refresh();
  };

  const chooseShrine = (id: number) => {
    const sector = simRef.current.sectors.find((item) => item.id === id);
    if (!sector) return;
    if (selectedSquads(simRef.current).length) command({ kind: 'shrine', entity: sector });
    else {
      scene.current?.setTargetSimCoords(sector.flagX, sector.flagY);
      setNotice(`${sector.name} · select squads to issue an order`);
    }
  };

  const chooseVehicle = (id: string) => {
    const entity = simRef.current.units.find((item) => item.id === id && item.team === 'neutral');
    if (entity && UNIT_STATS[entity.kind].isVehicle) command({ kind: 'unit', entity });
  };

  const chooseBuilding = (id: string, center = false) => {
    const building = simRef.current.buildings.find(
      (item) => item.id === id && item.team === 'blue',
    );
    if (!building) return;
    simRef.current.units.forEach((unit) => {
      unit.selected = false;
    });
    selected.current = id;
    selectedBridge.current = null;
    changeAttack(false);
    if (center) scene.current?.setTargetSimCoords(building.x, building.y);
    sound.playOrder();
    setNotice('');
    refresh();
  };

  const chooseBridge = (site: BridgeSite) => {
    simRef.current.units.forEach((unit) => {
      unit.selected = false;
    });
    selected.current = null;
    selectedBridge.current = site;
    changeAttack(false);
    sound.playOrder();
    setNotice('');
    refresh();
  };

  const cancelConstruction = () => {
    const sim = simRef.current;
    const buildingId = selected.current;
    const bridge = selectedBridge.current;
    if (buildingId && cancelStructure(sim, buildingId)) {
      scene.current?.clearBuildingModel(buildingId);
      selected.current = null;
    } else if (bridge && cancelBridge(sim, bridge)) {
      selectedBridge.current = null;
    } else {
      refresh();
      return;
    }

    sound.playOrder();
    setNotice('Construction canceled · gold refunded');
    refresh();
  };

  const selectUnit = (target: BattleTarget & { kind: 'unit' }, additive: boolean) => {
    if (!additive)
      simRef.current.units.forEach((unit) => {
        unit.selected = false;
      });
    target.entity.selected = additive ? !target.entity.selected : true;
    selected.current = null;
    selectedBridge.current = null;
    sound.playOrder();
    setNotice('');
    refresh();
  };

  const pointerPosition = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!scene.current || gesture.current || event.button > 2) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    sound.unlock();
    const point = pointerPosition(event);
    if (placementMode.current) pointer.current = { x: event.clientX, y: event.clientY };
    edge.current = { x: 0, y: 0 };

    const rotates = event.button === 1 && !event.shiftKey;
    const pans =
      event.button === 1 || (event.button === 0 && (event.altKey || (panMode && !event.shiftKey)));
    gesture.current = {
      id: event.pointerId,
      button: event.button,
      mode: rotates ? 'rotate' : pans ? 'pan' : 'default',
      moved: false,
      start: point,
      last: point,
    };
  };

  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const battlefield = scene.current;
    if (!battlefield) return;
    const drag = gesture.current;
    const point = pointerPosition(event);

    if (drag?.id === event.pointerId) {
      if (!drag.moved && Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < CLICK_SLOP)
        return;
      drag.moved = true;
      if (drag.mode !== 'default') {
        if (drag.mode === 'rotate') {
          battlefield.rotateView((drag.last.x - point.x) * 0.008, (point.y - drag.last.y) * 0.005);
        } else {
          battlefield.dragView(drag.last, point);
        }
        drag.last = point;

        return;
      }

      if (
        drag.button === 0 &&
        !placementMode.current &&
        !settings.current.attack &&
        Math.hypot(point.x - drag.start.x, point.y - drag.start.y) >= CLICK_SLOP
      ) {
        setDragBox({ start: drag.start, end: point });
      }

      return;
    }

    if (event.pointerType === 'mouse') {
      const rect = event.currentTarget.getBoundingClientRect();
      const drift = (v: number, extent: number) =>
        Math.max(0, 1 - (extent - v) / 22) - Math.max(0, 1 - v / 22);
      edge.current = { x: drift(point.x, rect.width), y: drift(point.y, rect.height) };
    }
  };

  const cancelGesture = () => {
    gesture.current = null;
    setDragBox(null);
  };

  const pointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const battlefield = scene.current;
    const drag = gesture.current;
    if (!battlefield || drag?.id !== event.pointerId) return;
    const point = pointerPosition(event);
    cancelGesture();
    if (event.pointerType === 'touch') pointer.current = null;
    if (drag.button === 1 || (drag.mode === 'pan' && drag.moved)) return;

    const sim = simRef.current;
    const kind = placementMode.current;
    if (kind) {
      if (drag.button === 2) setPlacement(null);
      else if (Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < CLICK_SLOP) {
        const site = battlefield.placementPoint(event.clientX, event.clientY);
        if (!site) return;
        const error = placeStructure(sim, kind, site.x, site.y);
        if (!error) {
          setPlacement(null);
          setNotice('Construction started.');
        } else setPlacementError(error);
        refresh();
      }

      return;
    }

    if (
      drag.button === 0 &&
      !settings.current.attack &&
      Math.hypot(point.x - drag.start.x, point.y - drag.start.y) >= CLICK_SLOP
    ) {
      const picked = battlefield.selectUnitsInScreenBox(
        sim,
        Math.min(drag.start.x, point.x),
        Math.min(drag.start.y, point.y),
        Math.max(drag.start.x, point.x),
        Math.max(drag.start.y, point.y),
        event.shiftKey,
      );

      if (picked || !event.shiftKey) {
        selected.current = null;
        selectedBridge.current = null;
      }
      if (picked) sound.playOrder();
      setNotice('');
      refresh();
      if (picked) onInspect(event.currentTarget, { x: event.clientX, y: event.clientY });

      return;
    }

    if (demolish) {
      setDemolish(false);
      if (drag.button === 2) return;
      const building = battlefield.pick(sim, event.clientX, event.clientY);
      if (building?.kind === 'building' && building.entity.team === 'blue') {
        command(building, true);
        return;
      }

      const ground = battlefield.screenToSimCoords(event.clientX, event.clientY);
      if (!ground) return;
      const { x, y } = ground;
      const col = Math.floor(x / sim.tileSize);
      const row = Math.floor(y / sim.tileSize);
      const index = row * sim.level.width + col;
      const tile = sim.level.tiles[index];

      if (
        col < 0 ||
        row < 0 ||
        col >= sim.level.width ||
        row >= sim.level.height ||
        (!['village', 'rock', 'forest', 'bridge'].includes(tile) &&
          sim.villageSites.get(index)?.phase !== 'building')
      ) {
        setNotice('Choose your structure, a bridge, tree, rock outcrop or civilian building.');
        return;
      }

      let target = sim.barrels.find((b) => b.terrainTile === index);
      if (!target) {
        target = {
          id: 'terrain_' + index,
          terrainTile: index,
          x: (col + 0.5) * sim.tileSize,
          y: (row + 0.5) * sim.tileSize,
          hp: tile === 'rock' ? 190 : 110,
          exploded: false,
        };

        sim.barrels.push(target);
      }

      command({ kind: 'barrel', entity: target });
      return;
    }

    let target = battlefield.pick(sim, event.clientX, event.clientY);
    if (!target) return;
    if (drag.button === 2) {
      if (
        (!selectedSquads(sim).length && selected.current) ||
        ((target.kind === 'unit' || target.kind === 'building') && target.entity.team === 'blue')
      ) {
        const ground =
          target.kind === 'ground'
            ? target
            : battlefield.screenToSimCoords(event.clientX, event.clientY);
        if (ground) command({ kind: 'ground', x: ground.x, y: ground.y });
      } else command(target, target.kind === 'resident' || settings.current.attack);

      return;
    }

    if (target.kind === 'ground' && !settings.current.attack) {
      const point = battlefield.placementPoint(event.clientX, event.clientY);
      if (point) {
        const bridge = bridgeSiteAt(sim, point.x, point.y);
        if (bridge) {
          chooseBridge(bridge);
          onInspect(event.currentTarget, { x: event.clientX, y: event.clientY });
          return;
        }

        const building = sim.buildings.find(
          (b) =>
            b.team === 'blue' &&
            b.construction > 0 &&
            Math.abs(point.x - b.x) < b.w / 2 &&
            Math.abs(point.y - b.y) < b.h / 2,
        );

        if (building) target = { kind: 'building', entity: building };
      }
    }

    if (settings.current.attack && target.kind === 'ground') command(target);
    else if (target.kind === 'unit' && target.entity.team === 'blue') {
      selectUnit(target, event.shiftKey);
      if (selectedSquads(sim).length)
        onInspect(event.currentTarget, { x: event.clientX, y: event.clientY });
    } else if (target.kind === 'building' && target.entity.team === 'blue') {
      if (settings.current.attack && selectedSquads(sim).length) command(target);
      else {
        chooseBuilding(target.entity.id);
        onInspect(event.currentTarget, { x: event.clientX, y: event.clientY });
      }
    } else if (target.kind === 'shrine') chooseShrine(target.entity.id);
    else if (target.kind !== 'ground' || event.pointerType === 'touch') command(target);
    else if (!event.shiftKey) {
      sim.units.forEach((unit) => {
        unit.selected = false;
      });
      selected.current = null;
      selectedBridge.current = null;
      setNotice('');
      refresh();
    }
  };

  const panFromMinimap = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const { left, top, span } = mapProjection(level);
    scene.current?.setTargetSimCoords(
      left + ((event.clientX - rect.left) / rect.width) * span,
      top + ((event.clientY - rect.top) / rect.height) * span,
    );
  };

  return {
    loading,
    panMode,
    setPanMode,
    mount,
    minimap,
    scene,
    simRef,
    hud,
    overlays,
    dragBox,
    notice,
    setNotice,
    error,
    paused,
    help,
    attack,
    muted,
    pencilEnabled,
    togglePencil,
    refresh,
    togglePause,
    openHelp,
    changeAttack,
    toggleMute,
    stop,
    chooseShrine,
    chooseVehicle,
    chooseBuilding,
    cancelConstruction,
    placement,
    placementError,
    setPlacement,
    demolish,
    setDemolish,

    battlefieldEvents: {
      onPointerDown: pointerDown,
      onPointerMove: pointerMove,
      onPointerUp: pointerUp,
      onLostPointerCapture: cancelGesture,
      onPointerCancel: () => {
        pointer.current = null;
        cancelGesture();
      },
      onPointerLeave: () => {
        edge.current = { x: 0, y: 0 };
      },
    },

    minimapEvents: {
      onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        minimapDrag.current = event.pointerId;
        panFromMinimap(event);
      },
      onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
        if (minimapDrag.current === event.pointerId) panFromMinimap(event);
      },
      onLostPointerCapture() {
        minimapDrag.current = null;
      },
    },
  };
}
