// Share weather and per-tile ground changes with the terrain and vegetation shaders.

import * as THREE from 'three';
import { WORLD_UNITS_PER_TILE } from '../constants';
import { floodDepth } from '../battleEvents';
import type { GameSimulation } from '../types';

export class GroundConditions {
  readonly size: { value: THREE.Vector2 };
  readonly mask: { value: THREE.DataTexture };
  readonly weather = { value: new THREE.Vector3() };
  readonly rainBand = { value: new THREE.Vector4() };
  readonly wind = { value: new THREE.Vector3() };
  readonly flood = { value: 0 };
  private readonly pixels: Uint8Array;
  private scarRevision = -1;
  private treeRevision = -1;
  private groundRevision = -1;

  constructor(width: number, height: number) {
    this.size = {
      value: new THREE.Vector2(width * WORLD_UNITS_PER_TILE, height * WORLD_UNITS_PER_TILE),
    };
    this.pixels = new Uint8Array(width * height * 4);
    const texture = new THREE.DataTexture(this.pixels, width, height);
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    this.mask = { value: texture };
    texture.needsUpdate = true;
  }

  update(sim: GameSimulation) {
    const { weather } = sim;
    const band = weather.band;
    this.weather.value.set(weather.gust, weather.current.rain, sim.stats.elapsedTime);
    this.rainBand.value.set(band.x, band.z, band.inner, band.outer);
    this.wind.value.set(Math.cos(weather.windAngle), Math.sin(weather.windAngle), weather.gust);
    this.flood.value = floodDepth(sim);

    if (
      this.scarRevision === sim.fire.scarRevision &&
      this.treeRevision === sim.fire.treeRevision &&
      this.groundRevision === sim.events.groundRevision
    )
      return;

    this.scarRevision = sim.fire.scarRevision;
    this.treeRevision = sim.fire.treeRevision;
    this.groundRevision = sim.events.groundRevision;

    // The shaders read RGBA as scorch, tree loss, wetness and flooding.
    this.pixels.fill(0);
    for (const cell of sim.fire.scars.keys()) this.pixels[cell * 4] = 255;
    for (const [cell, tree] of sim.fire.trees)
      this.pixels[cell * 4 + 1] = tree.sprouted ? 167 : 255;
    sim.events.wetGround.forEach((wet, cell) => {
      this.pixels[cell * 4 + 2] = Math.round(255 * wet);
    });
    for (const cell of sim.events.flood) this.pixels[cell * 4 + 3] = 255;
    this.mask.value.needsUpdate = true;
  }

  vegetation(material: THREE.Material, channel: 'r' | 'g' = 'r') {
    const compile = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.burnMap = this.mask;
      shader.uniforms.burnSize = this.size;
      shader.vertexShader =
        'uniform sampler2D burnMap; uniform vec2 burnSize;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
            vec2 plantRoot = instanceMatrix[3].xz;
            vec2 burnUv = (floor(plantRoot / 2.) * 2. + 1.) / burnSize;
            if (all(greaterThan(burnUv, vec2(0.))) && all(lessThan(burnUv, vec2(1.))))
              transformed *= 1. - texture2D(burnMap, burnUv).${channel};
            #include <project_vertex>
          `,
        );
    };

    material.customProgramCacheKey = () => key + '/burned-plants/' + channel;
  }

  dispose() {
    this.mask.value.dispose();
  }
}
