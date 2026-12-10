// Battle rendering and picking across screen, world and simulation coordinates.

import { citadels } from '../citadel';
import { VillagePeople } from './villagePeople';
import { assembleModel, makeWorksite } from './construction';
import { BattleParticles } from './battleParticles';
import { BorderFade } from './borderFade';
import { timberDeck } from './timberDeck';
import { bridgeSeconds, type BridgeSite } from '../bridges';
import { deadfallMesh } from './settlement';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createDaylightSky } from './daylightSky';
import { createPrecipitation } from './precipitation';
import { createLightning } from './lightning';
import { createWildlife } from './wildlife';
import type { BattleWeather } from '../weather';
import { BattleFire } from './battleFire';
import { GroundConditions } from './groundConditions';
import { sound } from '../audio';
import { BattleLighting, NOON_SECONDS, SHADOW_ONLY_LAYER } from './battleLighting';
import { BUILDING_STATS, ORDER_COLORS, TILE_SIZE, UNIT_STATS } from '../constants';
import { constructionTime, inspectPlacement, type BuildChoice } from '../economy';
import { GameSimulation, Team } from '../types';
import type { BattleTarget } from './picking';
import { applyTeamColors, createMaterialBank, MaterialBank } from './materials';
import { readTeamColors } from '../teamColors';
import { PlacementPreview } from './placementPreview';
import { squadOrderStyle, SquadRoutes } from './squadRoutes';
import { riverLevel } from './river';
import { regionFor } from '../generateRealm';
import { dustStructure } from './structureSnow';
import {
  BuildingMeshHandle,
  createBarrelMesh,
  createBuildingMesh,
  createShrineMesh,
  ShrineMeshHandle,
} from './modelsBuildings';
import { createUnitMesh, UnitMeshHandle } from './modelsUnits';
import { buildTerrain3D, TerrainVisuals, WORLD_UNITS_PER_TILE } from './terrainBuilder';

export const WORLD_SCALE = WORLD_UNITS_PER_TILE / TILE_SIZE;

export interface ProjectedBubble {
  id: string;
  x: number;
  y: number;
  text: string;
  team: Team;
}

export interface ProjectedHealthBar {
  id: string;
  x: number;
  y: number;
  hpRatio: number;
  driverRatio: number | null;
  team: Team;
  selected: boolean;
  isHijackable: boolean;
  activity?: string;
  isBuilding: boolean;
}

export interface OverlayProjection {
  building: { name: string; x: number; y: number; team: Team } | null;
  bubbles: ProjectedBubble[];
  bars: ProjectedHealthBar[];
  shrines: Array<{ id: number; x: number; y: number }>;
}

const DEFAULT_AZIMUTH = Math.PI / 5;
const DEFAULT_TILT = THREE.MathUtils.degToRad(-31);
const MIN_TILT = THREE.MathUtils.degToRad(-89);
const MIN_ORBIT_PITCH = THREE.MathUtils.degToRad(6);
const MAX_TILT = Math.PI / 5;
const MIN_CAMERA_DISTANCE = 2.8;
const MAX_CAMERA_DISTANCE = 52;
const ZOOM_BLUR_START_DISTANCE = 15;
const CAMERA_FOCUS_HEIGHT = 0.35;
const CAMERA_GROUND_CLEARANCE = 1.5;
const CAMERA_CLEARANCE_LOOKAHEAD = 4;

export class BattleScene {
  private container: HTMLElement;
  private borderFade: BorderFade;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private sky: ReturnType<typeof createDaylightSky>;
  private lighting: BattleLighting;
  private weather: BattleWeather;
  private precipitation: ReturnType<typeof createPrecipitation>;
  private wildlife: ReturnType<typeof createWildlife>;
  private readonly lightning = createLightning();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private heardStrike = -1;
  private mats: MaterialBank;
  private placementPreview: PlacementPreview;
  private terrain: TerrainVisuals;
  private nextShadowUpdate = 0;

  public readonly isSoftwareGl: boolean;

  private unitHandles = new Map<string, UnitMeshHandle>();
  private buildingHandles = new Map<string, BuildingMeshHandle>();
  private shrineHandles = new Map<number, ShrineMeshHandle>();
  private barrelHandles = new Map<string, THREE.Group>();
  private projectileMeshes = new Map<string, THREE.Mesh>();
  private readonly particles = new BattleParticles();
  private readonly fireVisuals = new BattleFire();
  private readonly groundConditions: GroundConditions;
  private rallyGroup: THREE.Group;
  private rallyLine: THREE.Line;
  private rallyBeacon: THREE.Mesh;
  private squadRoutes: SquadRoutes;

  private projGeo: THREE.SphereGeometry;
  private boltGeo: THREE.CylinderGeometry;
  private projMats: Record<string, THREE.Material>;

  // Camera distances here are in world units. Orders use simulation coordinates.
  public targetX = 12;
  public targetZ = 12;
  public targetDist = 35;
  public pencilEnabled = true;
  private camX = 12;
  private camZ = 12;
  private camFocusY = 0;
  private camDist = 35;
  private camAzimuth = DEFAULT_AZIMUTH;
  private targetAzimuth = DEFAULT_AZIMUTH;
  private camTilt = DEFAULT_TILT;
  private targetTilt = DEFAULT_TILT;
  private mapWorldW: number;
  private mapWorldH: number;

  private readonly _raycaster = new THREE.Raycaster();
  private readonly _viewPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly _ndc = new THREE.Vector2();
  private readonly _hitVec = new THREE.Vector3();
  private readonly _projVec = new THREE.Vector3();

  public readonly loadStatus = { loaded: 0, total: 0, ready: false };
  private terrainRevision = 0;
  private bridgeVersion = -1;
  private villageRevision = 0;
  private villagePeople: VillagePeople;

  private works = new Map<
    string | BridgeSite,
    {
      model: THREE.Group;
      assembly: ReturnType<typeof assembleModel>;
      site: ReturnType<typeof makeWorksite>;
    }
  >();

  private endWork(id: string | BridgeSite) {
    const job = this.works.get(id);
    if (job) {
      job.assembly.finish();
      job.site.dispose();
      this.works.delete(id);
    }
  }

  private showWork(
    id: string | BridgeSite,
    model: THREE.Group,
    progress: number,
    time: number,
    axis: 'x' | 'y' | 'z',
    skip: THREE.Object3D[] = [],
  ) {
    let job = this.works.get(id);
    if (job?.model !== model) {
      this.endWork(id);
      const assembly = assembleModel(model, axis, skip);
      const extent = assembly.bounds.getSize(new THREE.Vector3());
      const site =
        axis === 'y'
          ? makeWorksite(this.mats, extent.x + 0.22, extent.z + 0.2, Math.min(2.6, extent.y * 0.86))
          : makeWorksite(this.mats, 1.35, 1.28, 1.05);
      job = { model, assembly, site };
      this.works.set(id, job);
      this.scene.add(site.root);
    }

    const { bounds } = job.assembly;
    job.assembly.show(Math.max(0, (progress - 0.06) / 0.94));
    const pos = job.site.root.position;
    bounds.getCenter(pos);

    if (axis === 'y') pos.y = model.position.y;
    else {
      pos[axis] = THREE.MathUtils.lerp(bounds.min[axis], bounds.max[axis], progress);
      pos.y = this.terrain.heightAt(pos.x, pos.z);
    }
    job.site.update(progress, time);
  }

  private decks?: ReturnType<typeof timberDeck>;
  private scaffolds = new Map<BridgeSite, ReturnType<typeof timberDeck>>();

  private syncBridges(sim: GameSimulation) {
    if (this.bridgeVersion !== sim.bridgeVersion) {
      if (this.decks) {
        this.scene.remove(this.decks.group);
        this.decks.dispose();
      }

      this.decks = timberDeck(
        sim.level,
        sim.level.tiles.flatMap((t, i) => (t === 'bridge' ? [i] : [])),
        sim.bridgeAxes,
        this.terrain.groundAt,
        this.mats.architecture,
        undefined,
        this.terrain.roadApproach,
      );

      this.decks.group.traverse((n) => n.layers.enable(2));
      this.scene.add(this.decks.group);
      const surface = this.terrain;
      const deck = this.decks;
      surface.heightAt = (x, z) => Math.max(surface.groundAt(x, z), deck.heightAt(x, z));
      this.bridgeVersion = sim.bridgeVersion;
    }

    for (const site of sim.bridgeSites) {
      let deck = this.scaffolds.get(site);
      if (!deck) {
        deck = timberDeck(
          sim.level,
          site.cells,
          sim.bridgeAxes,
          this.terrain.groundAt,
          this.mats.architecture,
          site.horizontal,
          this.terrain.roadApproach,
        );

        this.scaffolds.set(site, deck);
        this.scene.add(deck.group);
      }

      this.showWork(
        site,
        deck.group,
        1 - site.remaining / bridgeSeconds,
        sim.stats.elapsedTime,
        site.horizontal ? 'x' : 'z',
      );
    }

    for (const [site, deck] of this.scaffolds)
      if (!sim.bridgeSites.includes(site)) {
        this.endWork(site);
        this.scene.remove(deck.group);
        deck.dispose();
        this.scaffolds.delete(site);
      }
  }

  private debris: { root: THREE.Group; age: number; startY: number }[] = [];

  private leaveWreck(root: THREE.Group) {
    this.debris.push({ root, age: 0, startY: root.position.y });
    if (this.debris.length > 36) this.removeModel(this.debris.shift()!.root);
  }

  private disposed = false;

  constructor(container: HTMLElement, sim: GameSimulation) {
    const manager = new THREE.LoadingManager();
    manager.onStart = manager.onProgress = (_, loaded, total) => {
      Object.assign(this.loadStatus, { loaded, total });
    };
    manager.onLoad = () => {
      this.loadStatus.ready = true;
    };
    this.container = container;
    this.mapWorldW = sim.level.width * WORLD_UNITS_PER_TILE;
    this.mapWorldH = sim.level.height * WORLD_UNITS_PER_TILE;

    // Software renderers need a slower shadow refresh to keep up.
    let isSoft = false;

    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
      const rName = dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      isSoft = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rName);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      isSoft = false;
    }

    this.isSoftwareGl = isSoft;

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(isSoft ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.localClippingEnabled = true;
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.weather = sim.weather;
    this.groundConditions = new GroundConditions(sim.level.width, sim.level.height);
    this.groundConditions.update(sim);

    this.lighting = new BattleLighting(
      this.scene,
      this.weather,
      isSoft,
      this.mapWorldW,
      this.mapWorldH,
    );

    this.lighting.update(sim.stats.elapsedTime);
    this.sky = createDaylightSky(
      this.renderer,
      this.lighting,
      this.weather,
      this.mapWorldW,
      this.mapWorldH,
    );

    this.precipitation = createPrecipitation(this.weather, this.groundConditions.rainBand);
    this.scene.background = this.lighting.fog.color;
    this.scene.add(this.sky.mesh, this.precipitation.group, this.lightning.group);
    this.borderFade = new BorderFade(this.renderer);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 220);

    const blueFort = sim.buildings.find((b) => b.kind === 'fort' && b.team === 'blue');
    this.targetX = blueFort
      ? blueFort.x * WORLD_SCALE + Math.sign(this.mapWorldW / 2 - blueFort.x * WORLD_SCALE) * 4
      : this.mapWorldW * 0.35;
    this.targetZ = blueFort
      ? blueFort.y * WORLD_SCALE + Math.sign(this.mapWorldH / 2 - blueFort.y * WORLD_SCALE) * 3
      : this.mapWorldH * 0.5;
    this.camX = this.targetX;
    this.camZ = this.targetZ;

    this.mats = createMaterialBank(
      sim.level.biome,
      Math.min(8, this.renderer.capabilities.getMaxAnisotropy()),
      true,
      manager,
    );

    applyTeamColors(this.mats, readTeamColors(window.location.search));
    this.villagePeople = new VillagePeople(this.mats);
    this.scene.add(this.villagePeople.group);
    this.placementPreview = new PlacementPreview(this.mats);
    this.scene.add(this.placementPreview.group);

    this.terrain = buildTerrain3D(
      sim.level,
      this.renderer,
      this.mats,
      manager,
      this.groundConditions,
      sim.fire,
    );

    this.wildlife = createWildlife(sim.level, this.terrain.groundAt);
    this.scene.add(this.terrain.group, this.wildlife.group);
    this.applyCameraTransform();
    this.lighting.frameShadows();

    this.projGeo = new THREE.SphereGeometry(0.085, 10, 8);
    this.boltGeo = new THREE.CylinderGeometry(0.013, 0.023, 0.34, 8);
    this.boltGeo.rotateX(Math.PI / 2);
    this.scene.add(this.particles.group, this.fireVisuals.group);

    this.projMats = {
      bullet: new THREE.MeshBasicMaterial({ color: 0xfef08a }),
      sniper: new THREE.MeshBasicMaterial({ color: 0xfde047 }),
      dawn: new THREE.MeshBasicMaterial({ color: 0xffe5a0 }),
      laser_blue: new THREE.MeshBasicMaterial({ color: this.mats.teamGlow.blue.color }),
      laser_red: new THREE.MeshBasicMaterial({ color: this.mats.teamGlow.red.color }),
      rocket: new THREE.MeshBasicMaterial({ color: 0xf97316 }),
      shell: new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
      firepot: new THREE.MeshStandardMaterial({
        color: 0x9f502a,
        roughness: 0.86,
        emissive: 0x672807,
        emissiveIntensity: 0.35,
      }),
      flame: new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.85 }),
    };

    this.rallyGroup = new THREE.Group();
    const rallyGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.2, 0),
      new THREE.Vector3(0, 0.2, 1),
    ]);
    const rallyMat = new THREE.LineBasicMaterial({ color: 0xfbbf24 });
    this.rallyLine = new THREE.Line(rallyGeo, rallyMat);
    this.rallyBeacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      this.mats.teamGlow.neutral,
    );
    this.rallyGroup.add(this.rallyLine, this.rallyBeacon);
    this.rallyGroup.visible = false;
    this.scene.add(this.rallyGroup);

    this.squadRoutes = new SquadRoutes(WORLD_SCALE);
    this.scene.add(this.squadRoutes.mesh);
  }

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public resize() {
    if (this.disposed) return;
    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public panTarget(right: number, down: number) {
    if (!right && !down) return;
    const cos = Math.cos(this.camAzimuth);
    const sin = Math.sin(this.camAzimuth);
    this.targetX = THREE.MathUtils.clamp(
      this.targetX + cos * right + sin * down,
      2,
      this.mapWorldW - 2,
    );
    this.targetZ = THREE.MathUtils.clamp(
      this.targetZ - sin * right + cos * down,
      2,
      this.mapWorldH - 2,
    );
  }

  public dragView(from: { x: number; y: number }, to: { x: number; y: number }) {
    const { height } = this.renderer.domElement.getBoundingClientRect();
    if (!height) return;
    const eye = this.camera.position;
    const rise = eye.y - this.camFocusY;
    const distance = Math.hypot(eye.x - this.camX, rise, eye.z - this.camZ);
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const unitsPerPixel = (2 * distance * Math.tan(halfFov)) / height;
    this.panTarget(
      (from.x - to.x) * unitsPerPixel,
      ((from.y - to.y) * unitsPerPixel * distance) / Math.max(rise, 0.3 * distance),
    );
  }

  public setTargetSimCoords(simX: number, simY: number) {
    this.targetX = THREE.MathUtils.clamp(simX * WORLD_SCALE, 2, this.mapWorldW - 2);
    this.targetZ = THREE.MathUtils.clamp(simY * WORLD_SCALE, 2, this.mapWorldH - 2);
  }

  public focusCascade(fall: { x: number; y: number; dx: number; dy: number }) {
    this.camX = this.targetX = fall.x * 2 + 1 + fall.dx;
    this.camZ = this.targetZ = fall.y * 2 + 1 + fall.dy;
    this.camAzimuth = this.targetAzimuth = Math.atan2(fall.dx, fall.dy) + 0.55;
    this.camTilt = this.targetTilt = -0.14;
    this.camDist = this.targetDist = 22;
  }

  public adjustZoom(factor: number) {
    this.targetDist = THREE.MathUtils.clamp(
      this.targetDist * factor,
      MIN_CAMERA_DISTANCE,
      MAX_CAMERA_DISTANCE,
    );
  }

  public rotateView(azimuthDelta: number, tiltDelta = 0) {
    this.targetAzimuth += azimuthDelta;
    this.targetTilt = THREE.MathUtils.clamp(this.targetTilt + tiltDelta, MIN_TILT, MAX_TILT);
  }

  public resetViewAngles() {
    const turn = Math.PI * 2;
    this.targetAzimuth =
      DEFAULT_AZIMUTH + turn * Math.round((this.camAzimuth - DEFAULT_AZIMUTH) / turn);
    this.targetTilt = DEFAULT_TILT;
  }

  public getMinimapCameraBounds() {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this._viewPlane.constant = CAMERA_FOCUS_HEIGHT - this.camFocusY;
    return [
      [rect.left, rect.top],
      [rect.right, rect.top],
      [rect.right, rect.bottom],
      [rect.left, rect.bottom],
    ].map(([x, y]) => {
      this.setPointerRay(x, y, rect);
      const ray = this._raycaster.ray;
      const far = this.camera.far / ray.direction.dot(this.camera.getWorldDirection(this._projVec));
      ray.at(Math.min(ray.distanceToPlane(this._viewPlane) ?? far, far), this._hitVec);

      return { x: this._hitVec.x / WORLD_SCALE, y: this._hitVec.z / WORLD_SCALE };
    });
  }

  public photographTerrain(size: number) {
    const span = Math.max(this.mapWorldW, this.mapWorldH) * 1.035;
    const camera = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 0.1, 240);
    camera.position.set(this.mapWorldW / 2, 115, this.mapWorldH / 2);
    camera.up.set(0, 0, -1);
    camera.lookAt(this.mapWorldW / 2, 0, this.mapWorldH / 2);
    camera.layers.set(2);
    this.terrain.group.traverse((node) => {
      if (!node.layers.isEnabled(SHADOW_ONLY_LAYER)) node.layers.enable(2);
    });
    this.scene.children.forEach((node) => {
      if (node instanceof THREE.Light) node.layers.enable(2);
    });

    const target = new THREE.WebGLRenderTarget(size, size, { colorSpace: THREE.SRGBColorSpace });
    const previous = this.renderer.getRenderTarget();
    const fog = this.scene.fog;
    const battleTime = this.lighting.elapsed;
    const shadow = this.lighting.key.shadow;
    const shadowIntensity = shadow.intensity;
    const pendingShadow = this.renderer.shadowMap.needsUpdate;
    const pixels = new Uint8Array(size * size * 4);

    try {
      this.lighting.update(NOON_SECONDS, false);
      this.mats.architecture.setDaylight(1);
      this.lighting.frameShadows();
      shadow.intensity = 0;
      this.renderer.shadowMap.needsUpdate = false;
      this.scene.fog = null;
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.scene, camera);
      this.renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    } finally {
      shadow.intensity = shadowIntensity;
      this.renderer.shadowMap.needsUpdate = pendingShadow;
      this.lighting.update(battleTime);
      this.mats.architecture.setDaylight(this.lighting.dayAmount);
      this.lighting.frameShadows();
      this.scene.fog = fog;
      this.renderer.setRenderTarget(previous);
      target.dispose();
    }

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const image = ctx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      const row = (size - y - 1) * size * 4;
      image.data.set(pixels.subarray(row, row + size * 4), y * size * 4);
    }

    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  public terrainStamp() {
    let stamp = 0;
    this.terrain.group.traverse((object) => {
      if (object instanceof THREE.Mesh) stamp += 1 + (object.material.map?.image ? 1 : 0);
    });

    return (
      stamp + this.bridgeVersion * 1031 + this.terrainRevision * 10000 + this.villageRevision * 7919
    );
  }

  private applyCameraTransform(dt?: number, weatherTime = 0) {
    const defaultReach = this.camDist * 0.72;
    const defaultRise = this.camDist * 0.695 - CAMERA_FOCUS_HEIGHT;
    const pitch = Math.atan2(defaultRise, defaultReach) + this.camTilt;
    const orbitPitch = Math.max(MIN_ORBIT_PITCH, pitch);
    const distance = Math.hypot(defaultReach, defaultRise);
    const reach = distance * Math.cos(orbitPitch);
    const rise = distance * Math.sin(orbitPitch);
    const eyeX = this.camX + reach * Math.sin(this.camAzimuth);
    const eyeZ = this.camZ + reach * Math.cos(this.camAzimuth);
    const { groundAt } = this.terrain;
    const eyeGround = groundAt(eyeX, eyeZ);
    const wideView = THREE.MathUtils.smoothstep(this.camDist, MIN_CAMERA_DISTANCE, 8);
    const clearance = THREE.MathUtils.lerp(0.42, CAMERA_GROUND_CLEARANCE, wideView);
    const lookahead = THREE.MathUtils.lerp(0.65, CAMERA_CLEARANCE_LOOKAHEAD, wideView);
    const near = THREE.MathUtils.lerp(0.12, 0.5, wideView);

    if (Math.abs(this.camera.near - near) > 0.001) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }

    const nearbyGround = Math.max(
      eyeGround,
      groundAt(eyeX - lookahead, eyeZ),
      groundAt(eyeX + lookahead, eyeZ),
      groundAt(eyeX, eyeZ - lookahead),
      groundAt(eyeX, eyeZ + lookahead),
    );

    const desiredFocusY = Math.max(
      groundAt(this.camX, this.camZ) + CAMERA_FOCUS_HEIGHT,
      nearbyGround + clearance - rise,
    );
    const smoothedFocusY =
      dt === undefined ? desiredFocusY : THREE.MathUtils.damp(this.camFocusY, desiredFocusY, 7, dt);
    this.camFocusY = Math.max(smoothedFocusY, eyeGround + clearance - rise);
    this.camera.position.set(eyeX, this.camFocusY + rise, eyeZ);
    this.camera.lookAt(this.camX, this.camFocusY, this.camZ);
    this.camera.rotateX(orbitPitch - pitch);

    const shake = this.reducedMotion.matches ? 0 : this.weather.tremor;
    if (shake > 0) {
      this.camera.rotateZ(shake * 0.006 * Math.sin(weatherTime * 29));
      this.camera.translateY(shake * 0.047 * Math.cos(weatherTime * 38));
    }
    this.camera.updateMatrixWorld();
  }

  private setPointerRay(
    clientX: number,
    clientY: number,
    rect = this.renderer.domElement.getBoundingClientRect(),
  ) {
    this._ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this._raycaster.setFromCamera(this._ndc, this.camera);

    return rect;
  }

  public pick(sim: GameSimulation, clientX: number, clientY: number): BattleTarget | null {
    const rect = this.setPointerRay(clientX, clientY);
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const candidates = new Map<THREE.Object3D, BattleTarget>();

    for (const entity of sim.units) {
      const model = this.unitHandles.get(entity.id);
      if (model) {
        candidates.set(model.bodyGroup, { kind: 'unit', entity });
        candidates.set(model.turretGroup, { kind: 'unit', entity });
      }
    }

    for (const entity of sim.buildings) {
      const model = this.buildingHandles.get(entity.id);
      if (model) candidates.set(model.root, { kind: 'building', entity });
    }

    for (const entity of sim.sectors) {
      const model = this.shrineHandles.get(entity.id);
      if (model) candidates.set(model.root, { kind: 'shrine', entity });
    }

    for (const entity of sim.barrels) {
      const model = this.barrelHandles.get(entity.id);
      if (model) candidates.set(model, { kind: 'barrel', entity });
    }

    for (const resident of sim.residents) {
      const figure = this.villagePeople.figureAt(resident.home);
      if (figure && resident.hp > 0) candidates.set(figure, { kind: 'resident', entity: resident });
    }

    const hits = this._raycaster.intersectObjects([...candidates.keys()], true);

    for (const hit of hits) {
      if ((hit.object as THREE.Mesh).material instanceof THREE.MeshBasicMaterial) continue;
      for (let parent: THREE.Object3D | null = hit.object; parent; parent = parent.parent) {
        const target = candidates.get(parent);
        if (target) return target;
      }
    }

    let closest: BattleTarget | undefined;
    let distance = 22;

    for (const entity of sim.units) {
      const point = this.projectSimToScreen(
        entity.x,
        entity.y,
        UNIT_STATS[entity.kind].isVehicle ? 1.05 : 0.35,
      );
      const delta = Math.hypot(x - point.x, y - point.y);

      if (point.visible && delta < distance) {
        distance = delta;
        closest = { kind: 'unit', entity };
      }
    }

    if (closest) return closest;
    const ground = this.groundFromRay();
    return ground && { kind: 'ground', ...ground };
  }

  public screenToSimCoords(clientX: number, clientY: number) {
    this.setPointerRay(clientX, clientY);
    return this.groundFromRay();
  }

  public placementPoint(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX >= rect.right ||
      clientY < rect.top ||
      clientY >= rect.bottom
    )
      return null;

    this.setPointerRay(clientX, clientY, rect);
    return this.groundFromRay(riverLevel);
  }

  private groundFromRay(minHeight = -Infinity) {
    const ray = this._raycaster.ray;
    const point = this._hitVec;
    const bounds = this.terrain.bounds;
    let start = 0;

    if (!bounds.containsPoint(ray.origin)) {
      if (!ray.intersectBox(bounds, point)) return null;
      start = point.distanceTo(ray.origin);
    }
    const far = this.camera.far / ray.direction.dot(this.camera.getWorldDirection(this._projVec));
    const aboveGround = () =>
      point.y > Math.max(minHeight, this.terrain.heightAt(point.x, point.z));

    // Walk along the ray until it dips below the ground, then narrow down the first crossing.
    let previous = start;

    for (let d = start; d <= far; d += 0.5) {
      ray.at(d, point);
      if (!aboveGround()) {
        let low = previous,
          high = d;

        for (let i = 0; i < 8; i++) {
          const mid = (low + high) / 2;
          ray.at(mid, point);
          if (aboveGround()) low = mid;
          else high = mid;
        }

        ray.at(high, point);
        if (
          point.x < bounds.min.x ||
          point.x > bounds.max.x ||
          point.z < bounds.min.z ||
          point.z > bounds.max.z
        )
          return null;

        return { x: point.x / WORLD_SCALE, y: point.z / WORLD_SCALE };
      }

      if (d > start && !bounds.containsPoint(point)) break;
      previous = d;
    }

    return null;
  }

  public projectSimToScreen(
    simX: number,
    simY: number,
    heightY = 0,
    rect = this.renderer.domElement.getBoundingClientRect(),
  ): { x: number; y: number; visible: boolean } {
    this._projVec.set(
      simX * WORLD_SCALE,
      heightY + this.terrain.heightAt(simX * WORLD_SCALE, simY * WORLD_SCALE),
      simY * WORLD_SCALE,
    );
    this._projVec.project(this.camera);

    const visible =
      Math.abs(this._projVec.z) <= 1 &&
      Math.abs(this._projVec.x) <= 1 &&
      Math.abs(this._projVec.y) <= 1;

    return {
      x: (this._projVec.x * 0.5 + 0.5) * rect.width,
      y: (-this._projVec.y * 0.5 + 0.5) * rect.height,
      visible,
    };
  }

  public selectUnitsInScreenBox(
    sim: GameSimulation,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    additive: boolean,
  ): boolean {
    if (!additive) {
      sim.units.forEach((u) => {
        u.selected = false;
      });
    }
    let picked = false;

    for (const u of sim.units) {
      if (u.team !== 'blue') continue;
      const p = this.projectSimToScreen(u.x, u.y, UNIT_STATS[u.kind].isVehicle ? 0.8 : 0.35);
      if (p.visible && p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2) {
        u.selected = true;
        picked = true;
      }
    }

    return picked;
  }

  public getProjectedOverlays(
    sim: GameSimulation,
    pointer: { x: number; y: number } | null,
  ): OverlayProjection {
    const bubbles: ProjectedBubble[] = [];
    const bars: ProjectedHealthBar[] = [];
    const rect = this.renderer.domElement.getBoundingClientRect();

    const nearby = (p: { x: number; y: number }) =>
      pointer && Math.hypot(pointer.x - p.x, pointer.y - (p.y + 12)) < 80;

    for (const u of sim.units) {
      const st = UNIT_STATS[u.kind];
      const topH = st.isVehicle ? 2.4 : 0.91;
      const damaged =
        u.team !== 'neutral' && (u.hp < u.maxHp || (st.isVehicle && u.driverHp < u.maxDriverHp));
      const boardable = u.team === 'neutral' && st.isVehicle && pointer;
      if (!u.bubbleText && !damaged && !boardable) continue;

      const sp = this.projectSimToScreen(u.x, u.y, topH, rect);
      const showBar = damaged || (boardable && nearby(sp));
      if (showBar || u.bubbleText) {
        if (!sp.visible) continue;

        if (showBar) {
          bars.push({
            id: u.id,
            x: sp.x,
            y: sp.y,
            hpRatio: Math.max(0, u.hp / u.maxHp),
            driverRatio:
              st.isVehicle && u.team !== 'neutral' ? Math.max(0, u.driverHp / u.maxDriverHp) : null,
            team: u.team,
            selected: u.selected,
            isHijackable: st.isVehicle && u.team === 'neutral',
            isBuilding: false,
          });
        }

        if (u.bubbleText) {
          bubbles.push({
            id: u.id,
            x: sp.x,
            y: sp.y - (showBar ? 18 : 6),
            text: u.bubbleText,
            team: u.team,
          });
        }
      }
    }

    let building: OverlayProjection['building'] = null;
    let labelDistance = 75;

    for (const b of sim.buildings) {
      if (pointer) {
        const face = this.projectSimToScreen(b.x, b.y, 1.4, rect);
        const label = this.projectSimToScreen(
          b.x,
          b.y,
          b.kind === 'fort' ? (b.citadelTier ?? 1) * 1.25 + 0.55 : 2.75,
          rect,
        );

        const d = Math.min(
          Math.hypot(pointer.x - face.x, pointer.y - face.y),
          Math.hypot(pointer.x - label.x, pointer.y - label.y),
        );

        if (face.visible && label.visible && d < labelDistance) {
          labelDistance = d;
          building = {
            name:
              b.kind === 'fort' ? citadels[b.citadelTier ?? 1].name : BUILDING_STATS[b.kind].name,
            team: b.team,
            x: label.x,
            y: label.y,
          };
        }
      }

      if (b.hp >= b.maxHp && !b.construction && !(b.team === 'blue' && b.queue.length)) continue;
      const topH =
        b.kind === 'fort' ? (b.citadelTier ?? 1) * 1.25 + 0.75 : b.kind === 'turret' ? 2.7 : 3.3;
      const sp = this.projectSimToScreen(b.x, b.y, topH, rect);
      if (!sp.visible) continue;

      bars.push({
        id: b.id,
        x: sp.x,
        y: sp.y,
        hpRatio: Math.max(0, b.hp / b.maxHp),
        driverRatio: null,
        team: b.team,
        selected: false,
        isHijackable: false,
        activity: b.construction
          ? 'Building · ' + Math.ceil(b.construction) + 's'
          : b.team === 'blue' && b.queue.length
            ? UNIT_STATS[b.queue[0]].shortName +
              ' · ' +
              Math.floor(100 * b.productionProgress) +
              '% · ' +
              b.queue.length +
              ' queued'
            : undefined,
        isBuilding: true,
      });
    }

    for (const site of sim.bridgeSites) {
      const first = site.cells[0];
      const last = site.cells[site.cells.length - 1];
      const width = sim.level.width;
      const x = (((first % width) + (last % width) + 1) * TILE_SIZE) / 2;
      const y = ((Math.floor(first / width) + Math.floor(last / width) + 1) * TILE_SIZE) / 2;
      const deckHeight = 0.85 - this.terrain.heightAt(x * WORLD_SCALE, y * WORLD_SCALE);
      const point = this.projectSimToScreen(x, y, deckHeight, rect);
      if (!point.visible) continue;

      bars.push({
        ...point,
        id: `bridge_${first}`,
        hpRatio: 1,
        driverRatio: null,
        team: 'blue',
        selected: false,
        isHijackable: false,
        isBuilding: true,
        activity: `Building · ${Math.ceil(site.remaining)}s`,
      });
    }

    const shrines = sim.sectors.flatMap((sector) => {
      if (!pointer && !sector.contested && !sector.captureTeam) return [];
      const projected = this.projectSimToScreen(sector.flagX, sector.flagY, 3.02, rect);
      return projected.visible && (sector.contested || sector.captureTeam || nearby(projected))
        ? [{ ...projected, id: sector.id }]
        : [];
    });

    return { building, bubbles, bars, shrines };
  }

  public syncAndRender(
    sim: GameSimulation,
    selectedBuildingId: string | null,
    dt: number,
    nowSec: number,
    placement: { kind: BuildChoice; x: number; y: number } | null,
    daylightSeconds = sim.stats.elapsedTime,
  ) {
    if (this.disposed) return '';

    if (sim.cleared.length !== this.terrainRevision) {
      const newlyCleared = sim.cleared.slice(this.terrainRevision);
      this.terrainRevision = sim.cleared.length;
      this.scene.remove(this.terrain.group);
      this.terrain.dispose();

      this.terrain = buildTerrain3D(
        sim.level,
        this.renderer,
        this.mats,
        new THREE.LoadingManager(),
        this.groundConditions,
        sim.fire,
      );

      this.scene.add(this.terrain.group);
      this.bridgeVersion = -1;

      for (const { index, tile } of newlyCleared) {
        const wreck = new THREE.Group();
        const x = ((index % sim.level.width) + 0.5) * WORLD_UNITS_PER_TILE;
        const z = (Math.floor(index / sim.level.width) + 0.5) * WORLD_UNITS_PER_TILE;
        wreck.position.set(x, tile === 'bridge' ? -0.21 : this.terrain.heightAt(x, z) + 0.1, z);

        for (let n = 0; n < 5; n++) {
          const timber = tile === 'forest' || tile === 'bridge';
          const geometry = timber
            ? new THREE.CylinderGeometry(0.07, 0.12, 0.86, 7)
            : new THREE.DodecahedronGeometry(0.23);
          const fragment = new THREE.Mesh(
            geometry,
            timber ? this.mats.copper : this.mats.stoneDark,
          );
          fragment.position.set(Math.cos(n * 4.2) * 0.53, 0.1, Math.sin(n * 4.2) * 0.53);
          fragment.rotation.set(0.18, n, 0.96 + n * 0.13);
          wreck.add(fragment);
        }

        this.scene.add(wreck);
        this.leaveWreck(wreck);
      }
    }

    if (this.villageRevision !== sim.villageRevision) {
      this.terrain.refreshVillages();
      this.villageRevision = sim.villageRevision;
    }
    this.syncBridges(sim);
    this.villagePeople.update(sim, WORLD_SCALE, this.terrain.heightAt);

    for (const wreck of this.debris) {
      wreck.age += dt;
      const t = Math.min(1, wreck.age * 1.6);
      wreck.root.rotation.z = t * 0.95;
      wreck.root.scale.y = 1 - t * 0.68;
      wreck.root.position.y = wreck.startY - t * 0.26;
    }

    this.camX = THREE.MathUtils.damp(this.camX, this.targetX, 12, dt);
    this.camZ = THREE.MathUtils.damp(this.camZ, this.targetZ, 12, dt);
    this.camDist = THREE.MathUtils.damp(this.camDist, this.targetDist, 10, dt);
    this.camAzimuth = THREE.MathUtils.damp(this.camAzimuth, this.targetAzimuth, 14, dt);
    this.camTilt = THREE.MathUtils.damp(this.camTilt, this.targetTilt, 14, dt);
    const weatherTime = sim.stats.elapsedTime;
    this.weather.update(weatherTime);

    const strike = this.weather.strike;
    if (strike && this.heardStrike !== strike.id) {
      const distance = Math.hypot(this.camX - strike.x, this.camZ - strike.z);
      const delay = 0.6 + Math.min(2.2, distance * 0.026);
      if (weatherTime - strike.time >= delay) {
        this.heardStrike = strike.id;
        sound.playThunder(1 / (1 + distance * 0.018));
      }
    }

    this.groundConditions.update(sim);
    const flash = this.weather.flash * (this.reducedMotion.matches ? 0.23 : 1);
    this.lighting.update(daylightSeconds, true, flash);
    this.mats.architecture.setDaylight(this.lighting.dayAmount);
    this.sky.update(weatherTime, flash);
    this.applyCameraTransform(dt, weatherTime);

    this.precipitation.update(
      weatherTime,
      this.camX,
      this.camFocusY,
      this.camZ,
      this.lighting.dayAmount,
      flash,
    );

    this.lightning.update(
      this.weather,
      weatherTime,
      (x, z) => Math.max(riverLevel, this.terrain.heightAt(x, z)),
      this.reducedMotion.matches,
    );

    this.wildlife.update(sim, this.terrain.groundAt);

    let placementError = '';
    const point = placement && this.placementPoint(placement.x, placement.y);
    if (placement && point) {
      const site = inspectPlacement(sim, placement.kind, point.x, point.y);
      this.placementPreview.show(
        sim,
        placement.kind,
        site,
        this.terrain.groundAt,
        this.terrain.roadApproach,
      );

      placementError = site.error;
    } else {
      this.placementPreview.group.visible = false;
    }

    // Models with no matching entity this frame are removed from the scene.
    const activeSectorIds = new Set<number>();

    for (const sec of sim.sectors) {
      activeSectorIds.add(sec.id);
      let sh = this.shrineHandles.get(sec.id);
      if (!sh || sh.team !== sec.team) {
        if (sh) {
          this.removeModel(sh.root);
        }
        sh = createShrineMesh(sec.team, this.mats);
        if (regionFor(sim.level) === 'winter') dustStructure(sh.root);
        this.shrineHandles.set(sec.id, sh);
        this.scene.add(sh.root);
      }

      sh.root.position.set(
        sec.flagX * WORLD_SCALE,
        this.terrain.heightAt(sec.flagX * WORLD_SCALE, sec.flagY * WORLD_SCALE) + 0,
        sec.flagY * WORLD_SCALE,
      );
      sh.root.rotation.y = -0.37;
      sh.banner.rotation.y =
        Math.sin(nowSec * 3.8 + sec.id) * 0.12 +
        this.weather.gust * (0.16 + 0.19 * Math.sin(nowSec * 5.2 + sec.id));

      if (sec.contested || (sec.captureTeam && sec.captureProgress > 0)) {
        sh.progressRing.visible = true;
        const s = 0.55 + sec.captureProgress * 0.65;
        sh.progressRing.scale.setScalar(s);
        const captureColor = (sh.progressRing.material as THREE.MeshBasicMaterial).color;
        if (sec.contested) captureColor.setHex(0xffce70);
        else if (sec.captureTeam) captureColor.copy(this.mats.teamGlow[sec.captureTeam].color);
      } else {
        sh.progressRing.visible = false;
      }
    }

    for (const [id, sh] of this.shrineHandles) {
      if (!activeSectorIds.has(id)) {
        this.removeModel(sh.root);
        this.shrineHandles.delete(id);
      }
    }

    const activeBuildingIds = new Set<string>();

    for (const b of sim.buildings) {
      activeBuildingIds.add(b.id);
      let bh = this.buildingHandles.get(b.id);
      if (!bh || bh.team !== b.team || bh.kind !== b.kind || bh.tier !== (b.citadelTier ?? 1)) {
        if (bh) {
          this.endWork(b.id);
          this.removeModel(bh.root);
        }
        bh = createBuildingMesh(b.kind, b.team, this.mats, b.citadelTier);
        if (regionFor(sim.level) === 'winter') dustStructure(bh.root);
        this.buildingHandles.set(b.id, bh);
        this.scene.add(bh.root);
      }

      bh.root.position.set(
        b.x * WORLD_SCALE,
        this.terrain.heightAt(b.x * WORLD_SCALE, b.y * WORLD_SCALE) + 0,
        b.y * WORLD_SCALE,
      );

      if (b.construction > 0)
        this.showWork(
          b.id,
          bh.root,
          1 - b.construction / constructionTime,
          sim.stats.elapsedTime,
          'y',
          bh.progressBarFill ? [bh.selectionRing, bh.progressBarFill] : [bh.selectionRing],
        );
      else this.endWork(b.id);

      bh.selectionRing.visible = b.id === selectedBuildingId;
      if (bh.turretGroup) {
        bh.turretGroup.rotation.y = Math.PI / 2 - b.turretAngle;
      }

      if (bh.grindstone) {
        bh.grindstone.rotation.x = nowSec * (b.team === 'neutral' ? 0.25 : 1.6);
      }
      if (bh.animatedCrane) {
        bh.animatedCrane.position.x = 1.0 + Math.sin(nowSec * 1.4) * 0.65;
      }

      if (bh.coreCrystal) {
        bh.coreCrystal.rotation.y = nowSec * 1.1;
      }
      if (bh.progressBarFill) {
        bh.progressBarFill.visible = b.id === selectedBuildingId;
        bh.progressBarFill.scale.y = Math.max(0.05, b.productionProgress);
      }
    }

    for (const [id, bh] of this.buildingHandles) {
      if (!activeBuildingIds.has(id)) {
        this.endWork(id);
        bh.selectionRing.visible = false;
        this.leaveWreck(bh.root);
        this.buildingHandles.delete(id);
      }
    }

    const activeUnitIds = new Set<string>();

    for (const u of sim.units) {
      activeUnitIds.add(u.id);
      let uh = this.unitHandles.get(u.id);
      if (!uh || uh.team !== u.team || uh.kind !== u.kind) {
        if (uh) {
          this.removeModel(uh.root);
        }
        uh = createUnitMesh(u.kind, u.team, this.mats);
        let seed = 2166136261;
        for (const c of u.id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
        seed = Math.imul(seed ^ (seed >>> 16), 0x85ebca6b);
        uh.root.userData.phase = ((seed >>> 0) / 4294967296) * 53;
        this.unitHandles.set(u.id, uh);
        this.scene.add(uh.root);
      }

      const st = UNIT_STATS[u.kind];
      uh.root.position.set(
        u.x * WORLD_SCALE,
        this.terrain.heightAt(u.x * WORLD_SCALE, u.y * WORLD_SCALE) + 0,
        u.y * WORLD_SCALE,
      );
      uh.selectionRing.visible = u.selected;
      if (u.selected) uh.selectionRing.material.color.set(ORDER_COLORS[squadOrderStyle(u)]);
      uh.bodyGroup.rotation.y = Math.PI / 2 - u.angle;

      if (st.isVehicle) {
        uh.turretGroup.rotation.y = Math.PI / 2 - u.turretAngle;
        const release = Math.sin(Math.PI * u.recoil);
        if (uh.throwingArm) uh.throwingArm.rotation.x = (u.kind === 'mml' ? -1.08 : 1.02) * release;
        if (uh.operator)
          uh.operator.rotation.x =
            0.07 + 0.018 * Math.sin(sim.stats.elapsedTime * 2.7) - 0.31 * release;

        const recoilOff = -u.recoil * 0.18;
        uh.turretGroup.position.x = Math.cos(u.turretAngle) * recoilOff;
        uh.turretGroup.position.z = Math.sin(u.turretAngle) * recoilOff;
        uh.beaconGroup.visible = u.team === 'neutral';

        if (u.team === 'neutral') {
          uh.beaconGroup.position.y = Math.sin(nowSec * 4.2) * 0.19;
          uh.beaconGroup.rotation.y = nowSec * 2.2;
        }
      } else {
        uh.figure?.pose(
          sim.stats.elapsedTime + uh.root.userData.phase,
          Math.hypot(u.vx, u.vy) > 5,
          u.recoil,
        );
      }
    }

    for (const [id, uh] of this.unitHandles) {
      if (!activeUnitIds.has(id)) {
        uh.selectionRing.visible = false;
        if (sim.boarded.delete(id)) this.removeModel(uh.root);
        else this.leaveWreck(uh.root);
        this.unitHandles.delete(id);
      }
    }

    const activeBarrels = new Set<string>();

    for (const br of sim.barrels) {
      if (br.terrainTile !== undefined) continue;
      activeBarrels.add(br.id);
      let mesh = this.barrelHandles.get(br.id);
      if (!mesh) {
        mesh = br.kind === 'deadfall' ? deadfallMesh(this.mats) : createBarrelMesh(this.mats);
        this.barrelHandles.set(br.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(
        br.x * WORLD_SCALE,
        this.terrain.heightAt(br.x * WORLD_SCALE, br.y * WORLD_SCALE) + 0,
        br.y * WORLD_SCALE,
      );
    }

    for (const [id, mesh] of this.barrelHandles) {
      if (!activeBarrels.has(id)) {
        this.removeModel(mesh);
        this.barrelHandles.delete(id);
      }
    }

    const activeProjs = new Set<string>();

    for (const p of sim.projectiles) {
      activeProjs.add(p.id);
      let mesh = this.projectileMeshes.get(p.id);
      if (!mesh) {
        const isBolt = p.kind === 'laser' || p.kind === 'sniper';
        const matKey = p.dawn
          ? 'dawn'
          : p.kind === 'laser'
            ? p.team === 'blue'
              ? 'laser_blue'
              : 'laser_red'
            : p.kind;

        mesh = new THREE.Mesh(
          isBolt ? this.boltGeo : this.projGeo,
          this.projMats[matKey] || this.projMats.bullet,
        );

        if (p.kind === 'rocket') mesh.scale.setScalar(1.35);
        else if (p.kind === 'flame') mesh.scale.setScalar(1.8);
        else if (p.kind === 'firepot') mesh.scale.set(1.04, 0.86, 1.04);
        else if (p.kind === 'shell') mesh.scale.setScalar(1.25);
        this.projectileMeshes.set(p.id, mesh);
        this.scene.add(mesh);
      }

      const flight = 1 - p.life / Math.max(0.001, p.maxLife);
      const arcHeight =
        p.kind === 'firepot'
          ? 1.6
          : p.kind === 'shell' || p.kind === 'rocket'
            ? Math.min(1.7, p.maxLife * 3.4)
            : 0;

      const arc = 4 * flight * (1 - flight) * arcHeight;
      mesh.position.set(
        p.x * WORLD_SCALE,
        this.terrain.heightAt(p.x * WORLD_SCALE, p.y * WORLD_SCALE) +
          THREE.MathUtils.lerp(p.launchHeight, 0.23, flight) +
          arc,
        p.y * WORLD_SCALE,
      );

      mesh.rotation.y = Math.atan2(p.vx, p.vy);
      if (p.kind === 'firepot') mesh.rotation.x = flight * Math.PI * 2;
    }

    for (const [id, mesh] of this.projectileMeshes) {
      if (!activeProjs.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }

    this.fireVisuals.update(sim, this.camera, WORLD_SCALE, this.terrain.heightAt);
    this.particles.update(sim.particles, this.camera, WORLD_SCALE, this.terrain.heightAt);

    const sb = selectedBuildingId
      ? sim.buildings.find((b) => b.id === selectedBuildingId && b.team === 'blue')
      : null;
    if (sb && (sb.kind === 'robot_factory' || sb.kind === 'vehicle_factory')) {
      this.rallyGroup.visible = true;
      const posAttr = this.rallyLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(
        0,
        sb.x * WORLD_SCALE,
        this.terrain.heightAt(sb.x * WORLD_SCALE, sb.y * WORLD_SCALE) + 0.25,
        sb.y * WORLD_SCALE,
      );

      posAttr.setXYZ(
        1,
        sb.rallyX * WORLD_SCALE,
        this.terrain.heightAt(sb.rallyX * WORLD_SCALE, sb.rallyY * WORLD_SCALE) + 0.25,
        sb.rallyY * WORLD_SCALE,
      );

      posAttr.needsUpdate = true;
      this.rallyBeacon.position.set(
        sb.rallyX * WORLD_SCALE,
        this.terrain.heightAt(sb.rallyX * WORLD_SCALE, sb.rallyY * WORLD_SCALE) +
          0.55 +
          Math.sin(nowSec * 5) * 0.12,
        sb.rallyY * WORLD_SCALE,
      );

      this.rallyBeacon.rotation.y = nowSec * 2.5;
    } else {
      this.rallyGroup.visible = false;
    }

    this.squadRoutes.update(sim.units, this.terrain.heightAt, sim.stats.elapsedTime);

    if (!this.isSoftwareGl || nowSec >= this.nextShadowUpdate) {
      this.lighting.frameShadows();
      this.renderer.shadowMap.needsUpdate = true;
      this.nextShadowUpdate = nowSec + 1 / 20;
    }
    this.terrain.animate(nowSec);

    const zoomBlur = THREE.MathUtils.smoothstep(
      this.camDist,
      ZOOM_BLUR_START_DISTANCE,
      MAX_CAMERA_DISTANCE,
    );

    this.borderFade.render(
      this.renderer,
      this.scene,
      this.camera,
      this.camDist,
      zoomBlur,
      dt,
      this.pencilEnabled,
    );

    return placementError;
  }

  public clearBuildingModel(id: string) {
    const model = this.buildingHandles.get(id);
    if (!model) return;
    this.endWork(id);
    this.removeModel(model.root);
    this.buildingHandles.delete(id);
  }

  private removeModel(root: THREE.Object3D) {
    this.scene.remove(root);
    const geometries = new Set<THREE.BufferGeometry>();
    const skeletons = new Set<THREE.Skeleton>();
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (!object.userData.sharedFigure) geometries.add(object.geometry);
      if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
      if (object.userData.ownsMaterial)
        [object.material].flat().forEach((material) => material.dispose());
    });

    geometries.forEach((geometry) => geometry.dispose());
    skeletons.forEach((skeleton) => skeleton.dispose());
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;

    for (const id of this.works.keys()) this.endWork(id);
    this.villagePeople.dispose();
    this.squadRoutes.dispose();

    this.rallyLine.geometry.dispose();
    (this.rallyLine.material as THREE.Material).dispose();
    this.rallyBeacon.geometry.dispose();

    this.projGeo.dispose();
    this.boltGeo.dispose();
    this.particles.dispose();
    this.fireVisuals.dispose();
    this.groundConditions.dispose();
    Object.values(this.projMats).forEach((m) => m.dispose());

    for (const handle of this.unitHandles.values()) {
      this.removeModel(handle.root);
    }

    for (const handle of this.buildingHandles.values()) this.removeModel(handle.root);
    for (const handle of this.shrineHandles.values()) this.removeModel(handle.root);
    for (const root of this.barrelHandles.values()) this.removeModel(root);
    for (const wreck of this.debris) this.removeModel(wreck.root);
    this.decks?.dispose();
    for (const deck of this.scaffolds.values()) deck.dispose();
    this.placementPreview.dispose();
    this.lighting.key.shadow.dispose();
    this.terrain.dispose();
    this.mats.dispose();
    this.envRenderTarget.dispose();
    this.sky.dispose();
    this.precipitation.dispose();
    this.lightning.dispose();
    this.wildlife.dispose();
    this.pmremGenerator.dispose();
    this.borderFade.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
