// Battle effects use separate batches for normal and additive blending.

import * as T from 'three';
import type { ParticleEntity } from '../types';

const capacity = 384;
const styles = [
  'smoke',
  'scorch',
  'ring',
  'spark',
  'explosion',
  'ember',
  'sigil',
  'slash',
  'ribbon',
  'dawnray',
  'water',
] as const;

const vertexShader = `
  attribute vec3 effect;
  varying vec2 p;
  varying vec3 fx;
  varying vec3 ink;

  void main() {
    p = uv * 2. - 1.;
    fx = effect;
    ink = instanceColor;
    gl_Position =
        projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
  }
`;

const fragmentShader = `
  varying vec2 p;
  varying vec3 fx;
  varying vec3 ink;

  float stroke(float d, float width) {
    return 1. - smoothstep(width, width + max(fwidth(d), .014), abs(d));
  }

  void main() {
    float r = length(p), a = atan(p.y, p.x), age = fx.y, alpha = 0., light = 1.;
    if (fx.x < .5) {
      float edge = .76 + .10 * sin(a * 5. + age * 4.) + .06 * cos(a * 3. - age * 5.);
      alpha = (1. - smoothstep(.17, edge, r)) * .73;
    } else if (fx.x < 1.5) {
      alpha = (1. - smoothstep(.1, .91 + .06 * sin(a * 7.), r)) * .65;
    } else if (fx.x < 2.5) {
      alpha = stroke(r - .86, .033) * (1. - .13 * cos(6. * a));
    } else if (fx.x < 3.5) {
      alpha = pow(max(0., 1. - r), 3.) +
              .8 * max(0., 1. - abs(p.x * p.y) * 65.) * max(0., 1. - r);
    } else if (fx.x < 4.5) {
      float flicker = .75 + .11 * sin(5. * a - age * 7.) + .05 * cos(3. * a + age * 6.);
      alpha = (1. - smoothstep(.12, flicker, r));
      light = 1.06 + (1. - smoothstep(.05, .46, r)) * (1. - age) * .65;
    } else if (fx.x < 5.5) {
      alpha = 1. - smoothstep(.15, .91, abs(p.x) + abs(p.y));
      light = 1.7;
    } else if (fx.x < 6.5) {
      float spokes = pow(.5 + .5 * cos(8. * a - 3. * age), 12.);
      alpha = stroke(r - .84, .033) + stroke(r - .63, .019) * (.45 + .55 * spokes);
      alpha += stroke(r - (.48 + .085 * cos(4. * a + age * 3.)), .027) +
               spokes * smoothstep(.64, .70, r) * (1. - smoothstep(.83, .91, r));
      light = 1.5;
    } else if (fx.x < 7.5) {
      float sweep = .9 - age * 1.9;
      float band = .065 + .055 * max(0., cos(a));
      alpha = stroke(r - .80, band) * smoothstep(-1.4, -.65, a - sweep) *
              (1. - smoothstep(.13, .54, a - sweep));
      light = 1.7;
    } else if (fx.x < 8.5) {
      float taper = max(.05, 1. - p.x * p.x);
      float wave = sin(7. * p.x - 8. * age) * .42 * taper;
      alpha = (stroke(p.y - wave, .055) + stroke(p.y + wave, .028) * .72) * sqrt(taper);
      alpha += .22 * exp(-abs(p.y - wave) * 5.) * taper;
      light = 1.13;
    } else if (fx.x < 9.5) {
      float taper = max(.03, 1. - p.x * p.x);
      float arch = .43 * taper;
      float feathers = pow(max(0., cos(21. * p.x - 7. * age)), 7.);
      alpha = (stroke(p.y - arch, .095) +
               .65 * stroke(abs(p.y - arch) - .28 * taper, .031) * feathers) *
              sqrt(taper);
      light = 1.23;
    } else {
      alpha = 1. - smoothstep(.17, .92, length(p * vec2(1.3, .7)));
      light = 1.19;
    }
    alpha = clamp(alpha * fx.z, 0., 1.);
    if (alpha < .009) discard;
    vec3 color = ink * light;
    if (fx.x > 3.5 && fx.x < 4.5)
      color = mix(vec3(1., .83, .38), ink, clamp(r * 1.55 + age * .45, 0., 1.));
    gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
  }
`;

export class BattleParticles {
  readonly group = new T.Group();
  private readonly batches = [this.batch(false), this.batch(true)];
  private readonly transform = new T.Object3D();
  private readonly color = new T.Color();
  private readonly along = new T.Vector3();
  private readonly side = new T.Vector3();
  private readonly normal = new T.Vector3();
  private readonly basis = new T.Matrix4();

  private batch(glow: boolean) {
    const geo = new T.PlaneGeometry(2, 2);
    const effect = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(
      T.DynamicDrawUsage,
    );
    geo.setAttribute('effect', effect);

    const material = new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: glow ? T.AdditiveBlending : T.NormalBlending,
    });

    material.forceSinglePass = true;
    const mesh = new T.InstancedMesh(geo, material, capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0, new T.Color());
    mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = glow ? 5 : 4;
    this.group.add(mesh);

    return { mesh, effect };
  }

  update(
    particles: ParticleEntity[],
    camera: T.Camera,
    scale: number,
    ground: (x: number, z: number) => number,
  ) {
    const obj = this.transform;
    this.batches.forEach(({ mesh }) => (mesh.count = 0));

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      const kind = styles.indexOf(p.kind);
      const age = 1 - Math.max(0, p.life / p.maxLife);
      const { mesh, effect } = this.batches[p.kind === 'ember' || p.kind === 'spark' ? 1 : 0];
      if (mesh.count === capacity) continue;
      const x = p.x * scale;
      const z = p.y * scale;
      const r = Math.max(0.035, p.radius * scale);
      obj.position.set(x, ground(x, z) + 0.045, z);
      obj.scale.setScalar(r);
      obj.quaternion.copy(camera.quaternion);

      if (p.kind === 'ribbon' || p.kind === 'dawnray') {
        const dx = Math.cos(p.angle!) * p.reach! * scale;
        const dz = Math.sin(p.angle!) * p.reach! * scale;
        const dy = ground(x + dx, z + dz) - ground(x, z);
        this.along.set(dx, dy, dz);
        const length = this.along.length();
        if (length < 0.03) continue;
        obj.position.addScaledVector(this.along, 0.5);
        obj.position.y += 0.27;
        this.along.normalize();
        this.normal.subVectors(camera.position, obj.position).normalize();
        this.side.crossVectors(this.normal, this.along).normalize();
        this.normal.crossVectors(this.along, this.side);
        obj.quaternion.setFromRotationMatrix(
          this.basis.makeBasis(this.along, this.side, this.normal),
        );
        obj.scale.set(length * 0.5, r, 1);
      } else if (p.kind === 'slash') {
        obj.rotation.set(-1.04, -(p.angle ?? 0), 0, 'YXZ');
        obj.position.y += 0.19;
      } else if (p.kind === 'sigil' || p.kind === 'scorch' || p.kind === 'ring') {
        obj.rotation.set(-Math.PI / 2, 0, 0);
        if (p.kind === 'sigil') obj.scale.multiplyScalar(0.7 + 0.44 * age);
      } else if (p.kind === 'ember') {
        obj.position.y += 0.18 + Math.sin(age * Math.PI) * 0.86;
        obj.scale.set(r * 0.42, r * 1.45, r);
        obj.rotateZ(0.8 * Math.sin(p.vx));
      } else if (p.kind === 'water') {
        obj.position.y += 0.25 + Math.sin(age * Math.PI) * 0.63 - 0.22 * age;
        obj.scale.set(r * 0.62, r, r);
      } else if (p.kind === 'smoke') {
        obj.position.y += 0.15 + age * 0.83;
        obj.scale.multiplyScalar(0.51 + age * 1.16);
      } else {
        obj.position.y += 0.21 + age * (p.kind === 'explosion' ? 0.69 : 0.26);
        obj.scale.multiplyScalar(p.kind === 'explosion' ? 0.55 + Math.sin(age * Math.PI) * 0.7 : 1);
      }

      obj.updateMatrix();
      const slot = mesh.count++;
      mesh.setMatrixAt(slot, obj.matrix);
      mesh.setColorAt(slot, this.color.set(p.color));
      effect.setXYZ(slot, kind, age, p.alpha * Math.min(1, (1 - age) * 2));
    }

    for (const { mesh, effect } of this.batches) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible)
        mesh.instanceMatrix.needsUpdate =
          mesh.instanceColor!.needsUpdate =
          effect.needsUpdate =
            true;
    }
  }

  dispose() {
    for (const { mesh } of this.batches) {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
