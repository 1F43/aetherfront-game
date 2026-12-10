// Each strike keeps the same branches as its glow fades.

import * as THREE from 'three';
import type { BattleWeather } from '../weather';

export function createLightning() {
  const group = new THREE.Group();
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 5);
  const glow = new THREE.MeshBasicMaterial({
    color: 0x8ca9ff,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const core = new THREE.MeshBasicMaterial({
    color: 0xf1efff,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });

  const halo = new THREE.InstancedMesh(cylinder, glow, 28);
  const bolts = new THREE.InstancedMesh(cylinder, core, 28);
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();
  let lastStrike = -1;

  for (const mesh of [halo, bolts]) {
    mesh.frustumCulled = false;
    mesh.renderOrder = mesh === halo ? 3 : 4;
    group.add(mesh);
  }

  group.visible = false;
  return {
    group,
    update(
      weather: BattleWeather,
      seconds: number,
      heightAt: (x: number, z: number) => number,
      reduceMotion: boolean,
    ) {
      const strike = weather.strike;
      const age = strike ? seconds - strike.time : Infinity;
      group.visible = !!strike && age < 0.4;
      if (!strike || !group.visible) return;

      if (strike.id !== lastStrike) {
        lastStrike = strike.id;
        let count = 0,
          salt = 9000 + 64 * strike.id;
        const jitter = (span: number) => (weather.roll(salt++) - 0.5) * span;
        const origin = new THREE.Vector3(strike.x, heightAt(strike.x, strike.z), strike.z);
        const trunk = Array.from({ length: 11 }, (_, index) => {
          const t = index / 10;
          return origin.clone().add(new THREE.Vector3(jitter(2.8) * t, t * 24, jitter(2.8) * t));
        });

        const segment = (a: THREE.Vector3, b: THREE.Vector3, radius: number) => {
          direction.subVectors(b, a);
          const length = direction.length();
          if (length < 0.001) return;
          dummy.position.lerpVectors(a, b, 0.5);
          dummy.quaternion.setFromUnitVectors(up, direction.divideScalar(length));
          dummy.scale.set(radius, length, radius);
          dummy.updateMatrix();
          bolts.setMatrixAt(count, dummy.matrix);
          dummy.scale.set(radius * 3.6, length, radius * 3.6);
          dummy.updateMatrix();
          halo.setMatrixAt(count++, dummy.matrix);
        };

        trunk.slice(1).forEach((p, index) => segment(trunk[index], p, 0.043 - index * 0.0013));

        for (const start of [2, 4, 6, 8]) {
          let fork = trunk[start];
          const dx = jitter(2.2),
            dz = jitter(2.2);

          for (let joint = 0; joint < 3; joint++) {
            const tip = fork
              .clone()
              .add(new THREE.Vector3(dx + jitter(0.96), -0.92 + jitter(0.78), dz + jitter(0.96)));
            segment(fork, tip, 0.023 - joint * 0.005);
            fork = tip;
          }
        }

        halo.count = bolts.count = count;
        halo.instanceMatrix.needsUpdate = bolts.instanceMatrix.needsUpdate = true;
      }

      const pulse = reduceMotion ? Math.exp(-age * 7) * 0.55 : weather.flash;
      core.opacity = Math.min(0.94, 1.32 * pulse);
      glow.opacity = 0.26 * pulse;
    },
    dispose() {
      halo.dispose();
      bolts.dispose();
      cylinder.dispose();
      glow.dispose();
      core.dispose();
    },
  };
}
