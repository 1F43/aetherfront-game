// Rain and snow wrap around the camera as it moves.

import * as THREE from 'three';
import type { BattleWeather } from '../weather';
import rainBandShader from './rainBand.glsl?raw';

const span = 80;
const ceiling = 38;

export function createPrecipitation(
  weather: BattleWeather,
  rainBand: THREE.IUniform<THREE.Vector4>,
) {
  const group = new THREE.Group();
  const time = { value: 0 };
  const focus = { value: new THREE.Vector3() };
  const wind = {
    value: new THREE.Vector2(
      Math.cos(weather.windAngle),
      Math.sin(weather.windAngle),
    ).multiplyScalar(weather.windSpeed),
  };

  const brightness = { value: 1 };
  const gust = { value: 0 };

  function layer(rain: boolean, count: number) {
    const positions = new Float32Array(count * 3);
    let seed = Math.floor(weather.offset * 65536) + (rain ? 2 : 1);
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

    for (let i = 0; i < count; i++) {
      positions[i * 3] = random() * span;
      positions[i * 3 + 1] = random() * ceiling;
      positions[i * 3 + 2] = random() * span;
    }

    const geometry = rain ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
    if (geometry instanceof THREE.InstancedBufferGeometry) {
      geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3),
      );
      geometry.setAttribute('dropPosition', new THREE.InstancedBufferAttribute(positions, 3));
      geometry.setIndex([0, 1, 2, 2, 1, 3]);
    } else {
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    }

    const intensity = { value: 0 };
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      defines: rain ? { RAIN: 1 } : {},

      uniforms: {
        time,
        focus,
        wind,
        gust,
        brightness,
        intensity,
        rainBand,
        span: { value: span },
        ceiling: { value: ceiling },
      },
      vertexShader: `
        #ifdef RAIN
        attribute vec3 dropPosition;
        varying vec2 streak;
        ${rainBandShader}
        #endif
        uniform float time, span, ceiling, intensity, gust;
        uniform vec3 focus;
        uniform vec2 wind;
        varying float alpha;

        void main() {
        #ifdef RAIN
          vec3 origin = dropPosition;
        #else
          vec3 origin = position;
        #endif
          float grain = fract(origin.x * .761 + origin.z * 1.91);
        #ifdef RAIN
          float speed = 15. + 7. * grain;
          vec2 drift = wind * (time * 2.35 + 1.3 * sin(time * .67 + origin.z * .07));
        #else
          float speed = 1.3 + .9 * grain;
          float gust = sin(time * .68 + origin.z * .09);
          vec2 drift =
              wind * (time * 1.5 + gust * (1. + 2. * intensity)) + .42 * sin(origin.yx + time);
        #endif
          float y = mod(origin.y - time * speed - focus.y, ceiling) - 12.;
          vec2 xz = mod(origin.xz + drift - focus.xz + span * .5, span) - span * .5;
        #ifndef RAIN
          xz -= wind * y * intensity * .92;
        #endif
          vec3 world = focus + vec3(xz.x, y, xz.y);
          vec4 view = modelViewMatrix * vec4(world, 1.);
        #ifdef RAIN
          vec4 run = modelViewMatrix * vec4(-wind.x * (.095 + .16 * gust), .29 + .32 * grain,
                                            -wind.y * (.095 + .16 * gust), 0.);
          vec2 across = vec2(run.y, -run.x);
          across /= max(length(across), .001);
          view += run * position.y;
          view.xy += across * position.x * clamp(-view.z * .00155, .008, .089);
          streak = position.xy;
        #else
          gl_PointSize = clamp((44. + 48. * grain) / max(1., -view.z), 1., 4.5);
        #endif
          gl_Position = projectionMatrix * view;
          alpha = (1. - smoothstep(span * .34, span * .49, length(xz))) *
                  (1. - smoothstep(ceiling - 17., ceiling - 12., y)) *
                  smoothstep(-12., -8., y) * smoothstep(1.6, 5., -view.z);
        #ifdef RAIN
          alpha *= rainCoverage(world.xz) * (.39 + .61 * grain);
        #endif
        }
      `,
      fragmentShader: `
        uniform float brightness, intensity;
        varying float alpha;
        #ifdef RAIN
        varying vec2 streak;
        #endif

        void main() {
        #ifdef RAIN
          float softSide = 1. - smoothstep(0., 1., abs(streak.x));
          float taper = smoothstep(0., .15, streak.y) * (1. - smoothstep(.52, 1., streak.y));
          vec3 tint = mix(vec3(.46, .59, .66), vec3(.68, .76, .81), softSide * softSide);
          gl_FragColor =
              vec4(tint * brightness, alpha * (.31 + .32 * intensity) * softSide * taper);
        #else
          float flake = 1. - smoothstep(.12, .5, length(gl_PointCoord - .5));
          gl_FragColor =
              vec4(vec3(.83, .90, .98) * brightness, alpha * flake * (.60 + .22 * intensity));
        #endif
        #include <colorspace_fragment>
        }
      `,
    });

    const mesh = rain ? new THREE.Mesh(geometry, material) : new THREE.Points(geometry, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 2;
    group.add(mesh);

    return {
      set(strength: number) {
        intensity.value = strength;
        const active = Math.round(count * strength);
        mesh.visible = active > 0;
        if (geometry instanceof THREE.InstancedBufferGeometry) geometry.instanceCount = active;
        else geometry.setDrawRange(0, active);
      },
      dispose() {
        geometry.dispose();
        material.dispose();
      },
    };
  }

  const odds = weather.climate.odds;
  const rain = odds.rain || odds.thunder ? layer(true, 6400) : null;
  const snow = odds.snow || odds.blizzard ? layer(false, 6900) : null;
  return {
    group,
    update(seconds: number, x: number, y: number, z: number, daylight: number, flash: number) {
      time.value = seconds;
      focus.value.set(x, y, z);
      gust.value = weather.gust;
      brightness.value = 0.32 + 0.68 * daylight + 0.3 * flash;
      rain?.set(weather.current.rain);
      snow?.set(weather.current.snow);
    },
    dispose() {
      rain?.dispose();
      snow?.dispose();
    },
  };
}
