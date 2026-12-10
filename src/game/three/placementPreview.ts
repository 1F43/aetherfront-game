// Show where the selected structure would sit before the player places it.

import * as THREE from 'three';
import type { BuildChoice, StructurePlacement } from '../economy';
import type { GameSimulation } from '../types';
import type { MaterialBank } from './materials';
import { createBuildingMesh } from './modelsBuildings';
import { riverLevel } from './river';
import { WORLD_UNITS_PER_TILE } from './terrainBuilder';
import { timberDeck } from './timberDeck';
import type { RoadApproach } from './roadSurface';

export class PlacementPreview {
  readonly group = new THREE.Group();
  private readonly ghostMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.49,
    depthWrite: false,
  });

  private readonly fill = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );

  private readonly outline = new THREE.LineLoop(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial(),
  );
  private model: THREE.Group | undefined;
  private deck: ReturnType<typeof timberDeck> | undefined;
  private modelKey = '';
  private footprintKey = '';
  private lastHeight: ((x: number, z: number) => number) | undefined;

  constructor(private readonly mats: MaterialBank) {
    this.group.add(this.fill, this.outline);
    this.group.visible = false;
  }

  show(
    sim: GameSimulation,
    kind: BuildChoice,
    site: StructurePlacement,
    heightAt: (x: number, z: number) => number,
    roadApproach: RoadApproach,
  ) {
    this.group.visible = true;
    const color = site.error ? 0xff645e : 0x70ffc5;
    this.ghostMaterial.color.setHex(color);
    this.fill.material.color.setHex(color);
    this.outline.material.color.setHex(color);

    const { tileX, tileY, wTiles, hTiles, bridge } = site;
    const footprintKey = `${tileX},${tileY},${wTiles},${hTiles}`;
    const size = WORLD_UNITS_PER_TILE;
    const x = (tileX + wTiles / 2) * size;
    const z = (tileY + hTiles / 2) * size;
    const terrainChanged = heightAt !== this.lastHeight;

    if (footprintKey !== this.footprintKey || terrainChanged) {
      this.footprintKey = footprintKey;
      this.lastHeight = heightAt;
      this.updateFootprint(x, z, wTiles, hTiles, heightAt);
    }
    const modelKey =
      kind === 'bridge' ? (bridge ? `bridge:${footprintKey}:${bridge.horizontal}` : '') : kind;

    if (modelKey !== this.modelKey || (bridge && terrainChanged)) {
      this.clearModel();
      this.deck?.dispose();
      this.deck = undefined;
      this.model = undefined;
      this.modelKey = modelKey;

      if (kind !== 'bridge') {
        const preview = createBuildingMesh(kind, 'blue', this.mats);
        preview.selectionRing.removeFromParent();
        preview.selectionRing.geometry.dispose();
        (preview.selectionRing.material as THREE.Material).dispose();
        this.model = preview.root;

        this.model.traverse((part) => {
          if (!(part instanceof THREE.Mesh)) return;
          part.material = this.ghostMaterial;
          part.castShadow = part.receiveShadow = false;
          part.renderOrder = 1;
        });
      } else if (bridge) {
        this.deck = timberDeck(
          sim.level,
          bridge.cells,
          sim.bridgeAxes,
          heightAt,
          undefined,
          bridge.horizontal,
          roadApproach,
        );

        this.model = this.deck.group;
        this.model.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          object.material = this.ghostMaterial;
          object.castShadow = object.receiveShadow = false;
          object.renderOrder = 1;
        });
      }

      if (this.model) this.group.add(this.model);
    }

    if (this.model && kind !== 'bridge') {
      this.model.position.set(
        x,
        site.error ? Math.max(riverLevel, heightAt(x, z)) : heightAt(x, z),
        z,
      );
    }
  }

  private updateFootprint(
    x: number,
    z: number,
    width: number,
    depth: number,
    heightAt: (x: number, z: number) => number,
  ) {
    const stepsX = width * 3,
      stepsZ = depth * 3;
    const geometry = new THREE.PlaneGeometry(
      width * WORLD_UNITS_PER_TILE,
      depth * WORLD_UNITS_PER_TILE,
      stepsX,
      stepsZ,
    );

    geometry.rotateX(-Math.PI / 2).translate(x, 0, z);
    const vertices = geometry.attributes.position;

    for (let i = 0; i < vertices.count; i++) {
      vertices.setY(i, Math.max(riverLevel, heightAt(vertices.getX(i), vertices.getZ(i))) + 0.06);
    }

    const perimeter: number[] = [];
    const stride = stepsX + 1;
    const add = (i: number) =>
      perimeter.push(vertices.getX(i), vertices.getY(i) + 0.04, vertices.getZ(i));
    for (let col = 0; col < stepsX; col++) add(col);
    for (let row = 0; row < stepsZ; row++) add(row * stride + stepsX);
    for (let col = stepsX; col > 0; col--) add(stepsZ * stride + col);
    for (let row = stepsZ; row > 0; row--) add(row * stride);
    this.fill.geometry.dispose();
    this.fill.geometry = geometry;
    this.outline.geometry.dispose();
    this.outline.geometry = new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute(perimeter, 3),
    );
  }

  private clearModel() {
    this.model?.removeFromParent();
    if (!this.deck)
      this.model?.traverse((part) => {
        if (part instanceof THREE.Mesh) part.geometry.dispose();
      });
  }

  dispose() {
    this.clearModel();
    this.deck?.dispose();
    this.fill.geometry.dispose();
    this.fill.material.dispose();
    this.outline.geometry.dispose();
    this.outline.material.dispose();
    this.ghostMaterial.dispose();
  }
}
