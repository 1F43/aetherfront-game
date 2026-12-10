// Draw the route from a selected squad to its destination.

import * as THREE from 'three';
import { ORDER_COLORS, orderMarkerScale } from '../constants';
import type { UnitEntity } from '../types';

const STRIDE = 6;
const TRAIL_WIDTH = 0.26;
const MARKER_RADIUS = 0.3;
const SURFACE_OFFSET = 0.105;
const SAMPLE_SPACING = 0.42;
const FIRST_DASH_DISTANCE = 0.25;

type Edge = [x: number, y: number, z: number, u: number, v: number];
type Direction = { x: number; z: number };

export function squadOrderStyle(unit: UnitEntity) {
  return unit.attackMove || unit.targetEntityId !== null ? 'attack' : 'move';
}

const vertexShader = `
  attribute vec3 route;
  varying vec2 glyph;
  varying float style;

  void main() {
    glyph = route.xy;
    style = route.z;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  uniform vec3 moveColor;
  uniform vec3 attackColor;
  uniform float phase;
  varying vec2 glyph;
  varying float style;

  void main() {
    bool attack = mod(style + 0.25, 2.0) > 1.0;
    vec3 ink = attack ? attackColor : moveColor;
    float alpha;
    if (style < 1.5) {
      float side = abs(glyph.x);
      float cycle = fract(glyph.y / 1.16 - phase);
      float arrow = abs(cycle - (0.55 - side * 0.20));
      float chevron =
          (1.0 - smoothstep(0.052, 0.085, arrow)) * (1.0 - smoothstep(0.80, 0.95, side));
      float guide = 1.0 - smoothstep(0.18, 0.29, side);
      alpha = max(guide * 0.8, chevron);
    } else {
      vec2 p = abs(glyph);
      float diamond = p.x + p.y;
      float distanceFromRing = abs((attack ? diamond * 0.86 : length(p)) - 0.73);
      float gap = abs(p.x - p.y);
      float arcs = (1.0 - smoothstep(0.065, 0.105, distanceFromRing)) *
                   smoothstep(0.10, 0.18, gap);
      alpha = max(arcs, 1.0 - smoothstep(0.20, 0.28, diamond));
    }
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(ink, alpha);
  #include <colorspace_fragment>
  }
`;

function joinNormal(normal: Direction, adjacent?: Direction): Direction {
  if (!adjacent) return normal;
  const scale = 1 / Math.max(0.7, 1 + normal.x * adjacent.x + normal.z * adjacent.z);
  return { x: (normal.x + adjacent.x) * scale, z: (normal.z + adjacent.z) * scale };
}

export class SquadRoutes {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      moveColor: { value: new THREE.Color(ORDER_COLORS.move) },
      attackColor: { value: new THREE.Color(ORDER_COLORS.attack) },
      phase: { value: 0 },
    },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });

  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private buffer = new THREE.InterleavedBuffer(new Float32Array(256 * STRIDE), STRIDE);
  private count = 0;
  readonly mesh = new THREE.Mesh(this.geometry, this.material);

  constructor(private readonly scale: number) {
    this.bindBuffer();
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
  }

  private bindBuffer() {
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(this.buffer, 3, 0));
    this.geometry.setAttribute('route', new THREE.InterleavedBufferAttribute(this.buffer, 3, 3));
  }

  update(units: UnitEntity[], heightAt: (x: number, z: number) => number, elapsed: number) {
    this.count = 0;
    this.material.uniforms.phase.value = this.reducedMotion.matches ? 0 : (elapsed * 1.25) % 1;

    for (const unit of units) {
      if (!unit.selected || unit.hp <= 0 || !unit.path.length) continue;
      this.addRoute(unit, heightAt);
    }

    this.mesh.visible = this.count > 0;
    this.geometry.setDrawRange(0, this.count);
    if (this.count === 0) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * STRIDE);
    this.buffer.needsUpdate = true;
  }

  private addRoute(unit: UnitEntity, heightAt: (x: number, z: number) => number) {
    const points = [unit, ...unit.path];
    const legs = [];
    let total = 0;

    for (let i = 1; i < points.length; i++) {
      const x = points[i - 1].x * this.scale;
      const z = points[i - 1].y * this.scale;
      const dx = points[i].x * this.scale - x;
      const dz = points[i].y * this.scale - z;
      const length = Math.hypot(dx, dz);
      if (length < 0.001) continue;

      legs.push({
        x,
        z,
        dx,
        dz,
        start: total,
        length,
        normal: { x: -dz / length, z: dx / length },
      });

      total += length;
    }

    if (!legs.length) return;

    const style = Number(squadOrderStyle(unit) === 'attack');
    const size = orderMarkerScale(unit.kind);
    const r = MARKER_RADIUS * size,
      halfWidth = TRAIL_WIDTH * size * 0.5;

    const edge = (x: number, z: number, u: number, v: number): Edge => [
      x,
      heightAt(x, z) + SURFACE_OFFSET * size,
      z,
      u,
      v,
    ];

    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      const first = Math.max(0, FIRST_DASH_DISTANCE * size - leg.start);
      const last = Math.min(leg.length, total - r * 0.75 - leg.start);
      if (first >= last) continue;
      const sections = Math.ceil((last - first) / SAMPLE_SPACING);
      let left: Edge | undefined;
      let right: Edge | undefined;

      for (let s = 0; s <= sections; s++) {
        const distance = s === sections ? last : THREE.MathUtils.lerp(first, last, s / sections);
        const x = leg.x + (leg.dx * distance) / leg.length;
        const z = leg.z + (leg.dz * distance) / leg.length;
        const adjacent =
          distance === 0 ? legs[i - 1] : distance === leg.length ? legs[i + 1] : undefined;
        const normal = joinNormal(leg.normal, adjacent?.normal);
        const dx = normal.x * halfWidth,
          dz = normal.z * halfWidth;
        const fromEnd = (leg.start + distance - total) / size;
        const nextLeft = edge(x + dx, z + dz, -1, fromEnd);
        const nextRight = edge(x - dx, z - dz, 1, fromEnd);
        if (left && right) this.quad(left, right, nextRight, nextLeft, style);
        left = nextLeft;
        right = nextRight;
      }
    }

    const destination = unit.path[unit.path.length - 1];
    const x = destination.x * this.scale;
    const z = destination.y * this.scale;
    this.quad(
      edge(x - r, z - r, -1, -1),
      edge(x + r, z - r, 1, -1),
      edge(x + r, z + r, 1, 1),
      edge(x - r, z + r, -1, 1),
      style + 2,
    );
  }

  private quad(a: Edge, b: Edge, c: Edge, d: Edge, style: number) {
    if (this.count + 6 > this.buffer.count) {
      const data = new Float32Array(this.buffer.array.length * 2);
      data.set(this.buffer.array);
      this.geometry.dispose();
      this.buffer = new THREE.InterleavedBuffer(data, STRIDE);
      this.bindBuffer();
    }

    const data = this.buffer.array;

    for (const vertex of [a, b, c, a, c, d]) {
      const offset = this.count++ * STRIDE;
      data.set(vertex, offset);
      data[offset + 5] = style;
    }
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
