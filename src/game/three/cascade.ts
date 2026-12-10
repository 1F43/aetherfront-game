// Build the waterfall and the rock ledges under it from the same profile.

import * as THREE from 'three';
import type { FlowTextures } from './flowTextures';
import { regionFor } from '../generateRealm';
import type { LevelData } from '../types';
import moltenShader from './molten.glsl?raw';
import rainShader from './rainRipples.glsl?raw';
import rainBandShader from './rainBand.glsl?raw';
import threads from '../vendor/waterThreads.glsl?raw';
import {
  cascadeProfiles,
  cascadeWidth,
  springStart,
  streamBend,
  waterHeight,
} from './cascadeProfile';

type WaterColors = { shallow: THREE.Color; deep: THREE.Color; foam: THREE.Color };

export function buildCascade(
  level: LevelData,
  terrain: THREE.BufferGeometry,
  groundAt: (x: number, z: number) => number,
  colors: WaterColors,
  flowTextures: FlowTextures,
  riverUV: (x: number, z: number) => [number, number],
  rainGround: THREE.IUniform<THREE.Vector3>,
  rainBand: THREE.IUniform<THREE.Vector4>,
) {
  if (!level.waterfalls?.length) return null;
  const region = regionFor(level);
  const profile = cascadeProfiles[region];
  const molten = region === 'lava';
  const time = { value: 0 };
  const group = new THREE.Group();

  const material = new THREE.MeshStandardMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    roughness: molten ? 0.88 : 0.52,
  });

  material.defines = {
    ...material.defines,
    ...(molten ? { MOLTEN: 1 } : region === 'winter' ? { ICY: 1 } : {}),
  };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      ...flowTextures.uniforms,
      flowTime: time,
      shallowTint: { value: colors.shallow },
      deepTint: { value: colors.deep },
      foamTint: { value: colors.foam },
      flowSpeed: { value: profile.speed },
      froth: { value: profile.froth },
      rainGround,
      rainBand,
    });

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `
          #include <common>
          attribute vec3 stream;
          attribute vec2 poolUV;
          varying vec3 channel;
          varying vec2 poolPoint;
          varying vec3 site;
          varying float surfaceUp;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        `
          #include <begin_vertex>
          channel = stream;
          poolPoint = poolUV;
          site = position;
          surfaceUp = normal.y;
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `
          #include <common>
          varying vec3 channel;
          varying vec2 poolPoint;
          varying vec3 site;
          varying float surfaceUp;
          uniform float flowTime, flowSpeed, froth;
          uniform vec3 shallowTint, deepTint, foamTint;
          const float flowSeed = .43;

          float flowHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.54);
          }

          float flowNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3. - 2. * f);
            return mix(mix(flowHash(i), flowHash(i + vec2(1, 0)), f.x),
                       mix(flowHash(i + vec2(0, 1)), flowHash(i + 1.), f.x), f.y);
          }
          #ifdef MOLTEN
          ${moltenShader}
          #else
          uniform sampler2D waveMap;
          ${threads}
          #endif
          #if !defined(MOLTEN) && !defined(ICY)
          uniform vec3 rainGround;
          ${rainBandShader}
          ${rainShader}
          #endif
        `,
      )
      .replace(
        '#include <color_fragment>',
        `
          #include <color_fragment>
          #if !defined(MOLTEN) && !defined(ICY)
          vec2 rainPoint = site.xz * 1.25;
          float rainFootprint = max(length(dFdx(rainPoint)), length(dFdy(rainPoint)));
          #endif
          float along = channel.y, across = channel.x, seed = channel.z;
          float bank = abs(across) + .12 * (flowNoise(vec2(along * 1.4, across + seed)) - .5);
          float edge = 1. - smoothstep(.84, 1.16, bank);
          float source = smoothstep(${springStart.toFixed(1)}, ${(springStart + 0.72).toFixed(2)}, along - .34 * across * across);
          diffuseColor.a = edge * source * (1. - smoothstep(5.5, 7., along));
          if (diffuseColor.a < .004) discard;

          float phase = along - site.y * .87 - flowTime * flowSpeed;
          vec3 glow = vec3(0.);
          #ifdef MOLTEN
          vec4 lava = moltenSurface(vec2(across * 1.55 + seed, (along - site.y * .78) * .83),
                                    flowTime * 1.6, bank, deepTint, shallowTint, foamTint);
          float basin = (1. - smoothstep(-.25, .04, site.y)) * smoothstep(1.4, 3.1, along);
          lava = mix(lava, moltenPool(poolPoint, flowTime, 1., deepTint, shallowTint, foamTint),
                     basin);
          diffuseColor.rgb = lava.rgb * (1. - .89 * lava.a);
          glow = lava.rgb * (.08 + lava.a * .92);
          #else
          float u = across * .5 + .5;
          float ripples = texture2D(waveMap, vec2(across * .20, phase * .16)).g - .5;
          float noise = field(u + ripples * .029, phase * 2.1 + seed, 1.) + ripples * .15;
          float crest = flowNoise(vec2(u * 5. + seed, phase * 2.7 + .57 * sin(u * 11. + seed)));

          float strands = smoothstep(.40, .71, .63 * noise + .37 * crest);
          float plunge = smoothstep(-.24, .78, along) * (1. - smoothstep(3.9, 4.8, along));
          float rings = length(vec2(across * 1.5, along - 4.05)) +
                        .22 * flowNoise(site.xz * 2.1 + flowTime * .22);
          float wash = (1. - smoothstep(.08, 1.28, rings)) * (.32 + .51 * strands) +
                       .10 * (1. - smoothstep(.2, 2.2, rings)) *
                           smoothstep(.72, .97, sin(rings * 12. - flowTime * 3.2 + noise));
          float white = clamp(froth * (wash + (.045 + .58 * strands) * plunge), 0., .88);
          float shallows = .14 + .30 * bank + .22 * noise;
          vec3 water = mix(deepTint, shallowTint, shallows);
          float glint = flowNoise(vec2(across * 4.1 + seed, phase * 4.2));
          water += vec3(.025, .035, .033) * smoothstep(.68, .93, glint) * (1. - plunge);
          diffuseColor.rgb = mix(water, foamTint, white);
          diffuseColor.a *= (.68 + .19 * plunge + .05 * strands) * (1. - .43 * bank) *
                            (1. - smoothstep(4.05, 6.1, along));
          #ifdef ICY

          float frost =
              .82 +
              .18 * smoothstep(.35, .74,
                               bank + .30 * flowNoise(vec2(along * 2., across * 8. + seed)));
          float flute = flowNoise(vec2(across * 24. + seed, along * .63));
          diffuseColor.rgb =
              mix(diffuseColor.rgb, mix(vec3(.36, .63, .73), vec3(.79, .91, .93), flute), frost);
          diffuseColor.a =
              mix(diffuseColor.a, edge * source * (1. - smoothstep(4.2, 6.1, along)), frost);
          #else

          float localRain = rainGround.y * rainCoverage(site.xz);
          if (localRain > .001) {
            float ripple = rainRipples(rainPoint, rainFootprint, rainGround.z, localRain).z;
            diffuseColor.rgb +=
                vec3(.07, .11, .13) * ripple * smoothstep(.78, .97, surfaceUp) * (1. - white);
          }
          #endif
          #endif
        `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glow;',
      );
  };

  const cobbles = new THREE.SphereGeometry(1, 12, 9);
  const rock = new THREE.MeshStandardMaterial({
    color: region === 'lava' ? '#615750' : '#999881',
    roughness: 0.96,
  });

  for (const fall of level.waterfalls) {
    const positions: number[] = [];
    const stream: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    const poolCoords: number[] = [];
    const seed = (fall.x * 0.37 + fall.y * 0.29) % 31;

    const locate = (along: number, side: number) => {
      const offset = side + streamBend(fall, along, profile);
      return [
        fall.x * 2 + 1 + fall.dx * along + fall.dy * offset,
        fall.y * 2 + 1 + fall.dy * along - fall.dx * offset,
      ];
    };

    const coords = terrain.getAttribute('position');
    const sourceNormals = terrain.getAttribute('normal');
    const triangles = terrain.getIndex()!;
    const vertices = new Map<number, number>();
    const cx = fall.x * 2 + 1,
      cz = fall.y * 2 + 1;

    const vertex = (index: number) => {
      const known = vertices.get(index);
      if (known !== undefined) return known;
      const x = coords.getX(index),
        z = coords.getZ(index);
      const along = (x - cx) * fall.dx + (z - cz) * fall.dy;
      const side = (x - cx) * fall.dy - (z - cz) * fall.dx - streamBend(fall, along, profile);
      const next = vertices.size;
      vertices.set(index, next);

      const bed = coords.getY(index);
      const width = Math.max(0.15, cascadeWidth(fall, along, profile));
      const basin = molten ? 0 : 1 - THREE.MathUtils.smoothstep(along, -2, -0.4);
      const inward = 1 - THREE.MathUtils.smoothstep(Math.abs(side) / width, 0.48, 0.94);
      const poolDepth = THREE.MathUtils.clamp(
        waterHeight(fall, profile, along, side) - bed,
        0,
        0.25,
      );
      poolCoords.push(...riverUV(x, z));
      positions.push(x, bed + basin * inward * poolDepth, z);
      normals.push(sourceNormals.getX(index), sourceNormals.getY(index), sourceNormals.getZ(index));
      stream.push(side / width, along, seed);

      return next;
    };

    // The liquid and cliff share every ledge and shoreline triangle.
    for (let i = 0; i < triangles.count; i += 3) {
      const a = triangles.getX(i);
      if (Math.abs(coords.getX(a) - cx) > 16 || Math.abs(coords.getZ(a) - cz) > 16) continue;
      indices.push(vertex(a), vertex(triangles.getX(i + 1)), vertex(triangles.getX(i + 2)));
    }

    for (let j = 0; j < (molten ? 0 : 10); j++) {
      const t = (j + 0.5) / 10,
        along = -11.25 + 16.4 * t + 0.44 * Math.sin(j * 6.1 + seed);
      const side =
        (j % 2 ? 1 : -1) *
        cascadeWidth(fall, along, profile) *
        (0.83 + 0.55 * Math.abs(Math.sin(7 * j + seed)));
      const [x, z] = locate(along, side);
      const radius = 0.18 + 0.34 * (0.5 + 0.5 * Math.sin(j * 3.62 + seed));
      const height = groundAt(x, z);

      if (
        Math.max(
          Math.abs(groundAt(x + radius, z) - height),
          Math.abs(groundAt(x, z + radius) - height),
        ) >
        radius * 0.52
      )
        continue;

      const stone = new THREE.Mesh(cobbles, rock);
      stone.scale.set(radius * 1.5, radius * 0.68, radius);
      stone.rotation.set(0.19 * Math.sin(seed + j), j * 2.41 + seed, 0.22 * Math.cos(j));
      stone.position.set(x, height - radius * 0.27, z);
      stone.castShadow = stone.receiveShadow = true;
      group.add(stone);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));

    geometry.setAttribute('poolUV', new THREE.Float32BufferAttribute(poolCoords, 2));
    geometry.setAttribute('stream', new THREE.Float32BufferAttribute(stream, 3));
    geometry.setIndex(indices);
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = 0;
    group.add(mesh);
  }

  return {
    group,
    animate(seconds: number) {
      time.value = seconds;
    },
    dispose() {
      for (const mesh of group.children as THREE.Mesh[])
        if (mesh.geometry !== cobbles) mesh.geometry.dispose();
      cobbles.dispose();
      rock.dispose();
      material.dispose();
    },
  };
}
