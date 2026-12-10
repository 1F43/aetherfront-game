// Fire effects reuse the same pool of instances across burning tiles.

import * as THREE from 'three';
import { buildingAt, cellCenter, fireRoll } from '../fireState';
import type { GameSimulation } from '../types';

const capacity = 2048;
const vertexShader = `
  attribute vec4 fireStyle;
  varying vec2 p;
  varying vec4 style;
  #include <fog_pars_vertex>

  void main() {
    p = uv;
    style = fireStyle;
    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.);
    gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
  }
`;

const fragmentShader = `
  uniform float clock;
  varying vec2 p;
  varying vec4 style;
  #include <fog_pars_fragment>

  void main() {
    vec2 uv = (p - .5) * 2.;
    float seed = style.y, age = style.z;
    float alpha = 0.;
    vec3 pigment;
    if (style.x < .5) {
      float flicker = clock * 9. + seed * 38.;
      float lift = p.y;
      float lean =
          (.37 * sin(lift * 5. - flicker) + .19 * sin(lift * 11. - flicker * 1.21)) *
          lift;
      float tip = .82 + .14 * sin(flicker * .78) + .077 * sin(flicker * 1.85);
      float body = abs(uv.x - lean - .16 * lift) /
                   max(.05, .70 * (1. - lift) + .13 * sin(lift * 8.));
      float contour = 1. - smoothstep(.65, .95, body);
      alpha =
          contour * smoothstep(.0, .07, lift) * (1. - smoothstep(tip - .15, tip, lift));
      float streak = .82 + .18 * sin(lift * 21. + uv.x * 3. - flicker * 1.29);
      float core =
          (1. - smoothstep(.17, .72, body)) * (1. - smoothstep(.045, .77, lift)) * streak;
      pigment = mix(vec3(1.32, .115, .008), vec3(1.48, .65, .14), core);
      pigment = mix(pigment, vec3(1.56, 1.02, .39), core * core * .64);
      alpha *= .90;
    } else if (style.x < 1.5) {
      float angle = atan(uv.y, uv.x);
      float shape = length(uv) - .09 * sin(angle * 3. + seed * 80. + age * 1.6) -
                    .065 * cos(angle * 5. - age * 2.);
      alpha = (1. - smoothstep(.12, .94, shape)) * sin(age * 3.14159) * .61;
      pigment = mix(vec3(.054, .042, .037), vec3(.20, .17, .15),
                    smoothstep(0., 1., age) * .86 + p.y * .14);
    } else {
      alpha = (1. - smoothstep(.1, .91, abs(uv.x) + abs(uv.y))) * sin(age * 3.14159);
      pigment = vec3(1.5, .55, .15);
    }
    alpha *= style.w;
    if (alpha < .009) discard;
    gl_FragColor = vec4(pigment, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  }
`;

export class BattleFire {
  readonly group = new THREE.Group();
  private readonly clock = { value: 0 };
  private readonly effects = new THREE.InstancedBufferAttribute(
    new Float32Array(capacity * 4),
    4,
  ).setUsage(THREE.DynamicDrawUsage);
  private readonly geometry = new THREE.PlaneGeometry(1, 1);

  private readonly material = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), clock: this.clock },
    vertexShader,
    fragmentShader,
    fog: true,
    transparent: true,
    depthWrite: false,
  });

  private readonly flames = new THREE.InstancedMesh(this.geometry, this.material, capacity);
  private readonly timber = new THREE.MeshStandardMaterial({ color: '#2d211c', roughness: 0.98 });
  private readonly trunk = new THREE.CylinderGeometry(0.092, 0.152, 0.67, 7);
  private readonly branch = new THREE.CylinderGeometry(0.023, 0.061, 0.55, 6);
  private readonly wrecks = new Map<number, THREE.Group>();
  private readonly pose = new THREE.Object3D();
  private treeRevision = -1;

  constructor() {
    this.geometry.setAttribute('fireStyle', this.effects);
    this.flames.count = 0;
    this.flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flames.frustumCulled = false;
    this.flames.renderOrder = 3;
    this.group.add(this.flames);
  }

  update(
    sim: GameSimulation,
    camera: THREE.Camera,
    scale: number,
    ground: (x: number, z: number) => number,
  ) {
    const time = sim.stats.elapsedTime;
    this.clock.value = time;
    this.flames.count = 0;
    if (this.treeRevision !== sim.fire.treeRevision) {
      this.treeRevision = sim.fire.treeRevision;

      for (const [cell, wreck] of this.wrecks) {
        const tree = sim.fire.trees.get(cell);
        if (tree && !tree.sprouted) continue;
        wreck.removeFromParent();
        this.wrecks.delete(cell);
      }

      for (const [cell, tree] of sim.fire.trees) {
        if (tree.sprouted || this.wrecks.has(cell)) continue;
        const center = cellCenter(sim, cell);
        const x = center.x * scale;
        const z = center.y * scale;
        const wreck = new THREE.Group();
        wreck.position.set(x, ground(x, z), z);
        wreck.rotation.y = fireRoll(cell, 71) * Math.PI * 2;

        const snag = new THREE.Mesh(this.trunk, this.timber);
        snag.position.y = 0.3;
        snag.rotation.z = 0.17;
        const limb = new THREE.Mesh(this.branch, this.timber);
        limb.position.set(0.13, 0.45, 0);
        limb.rotation.z = -0.84;

        const fall = new THREE.Mesh(this.branch, this.timber);
        fall.position.set(-0.54, 0.045, -0.12);
        fall.rotation.set(0.18, 0, Math.PI * 0.47);
        for (const mesh of [snag, limb, fall]) mesh.castShadow = mesh.receiveShadow = true;
        wreck.add(snag, limb, fall);
        this.group.add(wreck);
        this.wrecks.set(cell, wreck);
      }
    }

    const windX = Math.cos(sim.weather.windAngle);
    const windZ = Math.sin(sim.weather.windAngle);

    for (const fire of sim.fire.patches.values()) {
      const center = cellCenter(sim, fire.cell);
      const x = center.x * scale,
        z = center.y * scale;
      const fromCamera = Math.hypot(x - camera.position.x, z - camera.position.z);
      if (fromCamera > 135) continue;
      const age = time - fire.startedAt;
      const heat =
        fire.heat * Math.min(1, 0.34 + age * 0.45) * Math.min(1, (fire.endsAt - time) * 0.58);
      const village = sim.villageSites.get(fire.cell);
      const roof =
        fire.fuel === 'structure' && (village?.phase === 'standing' || buildingAt(sim, fire.cell));
      const stature =
        fire.fuel === 'grass' ? 0.63 : roof ? 1.54 : fire.fuel === 'woodland' ? 1.39 : 1.1;
      const base = ground(x, z);

      for (let i = 0; i < 3; i++) {
        const seed = fireRoll(fire.cell, i + 19);
        const rise =
          (stature * (0.62 + 0.32 * seed) + 0.13 * Math.sin(time * 10 + seed * 30)) *
          (0.55 + 0.45 * heat);
        const dx = (i - 1) * 0.47 + (seed - 0.5) * 0.27;
        const dz = (fireRoll(fire.cell, i + 67) - 0.5) * 1.08;
        const y = ground(x + dx, z + dz) + (roof && i !== 2 ? 0.72 : 0.02);

        this.add(
          camera,
          x + dx,
          y + rise * 0.46,
          z + dz,
          rise * (0.73 + seed * 0.24),
          rise,
          0,
          seed,
          0,
          heat,
        );
      }

      for (let i = 0; i < 4; i++) {
        const seed = fireRoll(fire.cell, 31 + i);
        const phase = (age * 0.39 + i * 0.25) % 1;
        const drift = phase * phase * sim.weather.windSpeed * 1.75;
        const spread = (0.69 + 1.18 * phase) * stature;

        this.add(
          camera,
          x + windX * drift + (seed - 0.5) * 0.56,
          base + stature * (0.94 + 2.59 * phase),
          z + windZ * drift,
          spread,
          spread * 0.79,
          1,
          seed,
          phase,
          heat * (1 - 0.27 * sim.weather.current.rain),
        );
      }

      for (let i = 0; i < 3; i++) {
        const seed = fireRoll(fire.cell, 41 + i);
        const phase = (age * (0.69 + seed * 0.2) + i * 0.34) % 1;
        this.add(
          camera,
          x + (seed - 0.5) * 0.93 + windX * phase * 0.84,
          base + stature * (0.52 + phase * 1.65),
          z + (fireRoll(fire.cell, 87 + i) - 0.5) * 0.85 + windZ * phase * 0.84,
          0.075,
          0.12,
          2,
          seed,
          phase,
          heat,
        );
      }
    }

    this.flames.visible = this.flames.count > 0;
    if (this.flames.visible)
      this.flames.instanceMatrix.needsUpdate = this.effects.needsUpdate = true;
  }

  private add(
    camera: THREE.Camera,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    kind: number,
    seed: number,
    age: number,
    heat: number,
  ) {
    if (this.flames.count >= capacity || heat <= 0) return;
    const pose = this.pose;
    pose.position.set(x, y, z);
    pose.rotation.set(0, Math.atan2(camera.position.x - x, camera.position.z - z), 0);
    pose.rotateX(kind === 0 ? -0.2 : -0.28);
    pose.scale.set(width, height, 1);
    pose.updateMatrix();
    const slot = this.flames.count++;
    this.flames.setMatrixAt(slot, pose.matrix);
    this.effects.setXYZW(slot, kind, seed, age, heat);
  }

  dispose() {
    this.group.removeFromParent();
    this.flames.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.timber.dispose();
    this.trunk.dispose();
    this.branch.dispose();
  }
}
