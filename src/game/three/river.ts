// Water, ice and lava use the same river mesh.

import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { FlowTextures } from './flowTextures';
import molten from './molten.glsl?raw';
import rainShader from './rainRipples.glsl?raw';
import rainBandShader from './rainBand.glsl?raw';
import type { LevelData } from '../types';

export const riverLevel = -0.24;

export function buildRiver(
  positions: number[],
  indices: number[],
  tint: [THREE.Color, THREE.Color, THREE.Color],
  region: NonNullable<LevelData['region']>,
  renderer: THREE.WebGLRenderer,
  flowTextures: FlowTextures,
  riverUV: (x: number, z: number) => [number, number],
  sediment: readonly number[],
  horizonDrop: (x: number, z: number) => number,
  rainGround: THREE.IUniform<THREE.Vector3>,
  rainBand: THREE.IUniform<THREE.Vector4>,
) {
  const lava = region === 'lava',
    frozen = region === 'winter';
  const geometry = new THREE.BufferGeometry();
  const plane: number[] = [],
    depths: number[] = [];
  const channels: number[] = [];
  const deposits: number[] = [];
  const vertices = new Map<number, number>();
  const reaches = new Map<string, THREE.Box3>();

  const compactIndices = indices.map((index) => {
    let local = vertices.get(index);
    if (local !== undefined) return local;
    local = depths.length;
    vertices.set(index, local);
    const x = positions[index * 3],
      z = positions[index * 3 + 2];
    const drop = horizonDrop(x, z);
    plane.push(x, -z, -drop);
    channels.push(...riverUV(x, z));
    deposits.push(sediment[index]);
    depths.push(riverLevel - drop - positions[index * 3 + 1]);

    const key = Math.floor(x / 12) + '/' + Math.floor(z / 12);
    let bounds = reaches.get(key);
    if (!bounds) reaches.set(key, (bounds = new THREE.Box3()));
    bounds.expandByPoint(new THREE.Vector3(x, riverLevel - drop, z));

    return local;
  });

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(plane, 3));
  geometry.setAttribute('bedDepth', new THREE.Float32BufferAttribute(depths, 1));
  geometry.setAttribute('channelUV', new THREE.Float32BufferAttribute(channels, 2));
  geometry.setAttribute('deposit', new THREE.Float32BufferAttribute(deposits, 1));
  geometry.setIndex(compactIndices);
  geometry.computeBoundingSphere();

  const waterBounds = Array.from(reaches.values(), (box) => box.expandByScalar(0.8));

  const reflector =
    !lava && !frozen && indices.length
      ? new Reflector(geometry, {
          textureWidth: 1,
          textureHeight: 1,
          multisample: 0,
          clipBias: 0.0004,
        })
      : null;

  if (reflector && !renderer.extensions.has('EXT_color_buffer_float')) {
    reflector.getRenderTarget().texture.type = THREE.UnsignedByteType;
  }
  const mirror = reflector?.material as THREE.ShaderMaterial | undefined;

  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    ...(!lava && THREE.UniformsUtils.clone(THREE.UniformsLib.lights)),
    time: { value: 0 },
    rainGround,
    rainBand,
    ...flowTextures.uniforms,
    reflection: { value: reflector?.getRenderTarget().texture ?? null },
    mirrorMatrix: { value: mirror?.uniforms.textureMatrix.value ?? new THREE.Matrix4() },
    shallowTint: { value: tint[0] },
    deepTint: { value: tint[1] },
    foamTint: { value: tint[2] },
    captures: { value: false },
  };

  const material = new THREE.ShaderMaterial({
    name: frozen ? 'River ice' : lava ? 'Molten current' : 'River surface',
    fog: true,
    lights: !lava,
    transparent: !lava && !frozen,
    uniforms,
    defines: lava ? { MOLTEN: 1 } : frozen ? { FROZEN: 1 } : {},
    vertexShader: `
      attribute float bedDepth;
      attribute float deposit;
      varying float bedMaterial;
      attribute vec2 channelUV;
      uniform mat4 mirrorMatrix;
      varying vec3 surfacePoint;
      varying vec4 reflectedUV;
      varying float waterDepth;
      varying vec2 riverPoint;
      #include <fog_pars_vertex>
      #ifndef MOLTEN
      #include <common>
      #include <shadowmap_pars_vertex>
      #endif

      void main() {
        vec4 vertex = vec4(position, 1.);
        vec4 worldPosition = modelMatrix * vertex;
        surfacePoint = worldPosition.xyz;
        reflectedUV = mirrorMatrix * vertex;
        waterDepth = bedDepth;
        bedMaterial = deposit;
        riverPoint = channelUV;
        vec4 mvPosition = modelViewMatrix * vertex;
        gl_Position = projectionMatrix * mvPosition;
      #ifndef MOLTEN
        vec3 transformedNormal = normalMatrix * vec3(0., 0., 1.);
      #include <shadowmap_vertex>
      #endif
      #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform bool captures;
      uniform sampler2D waveMap, fineWaveMap, reflection;
      uniform vec3 shallowTint, deepTint, foamTint;
      varying float bedMaterial;
      varying vec3 surfacePoint;
      varying vec4 reflectedUV;
      varying float waterDepth;
      varying vec2 riverPoint;
      #include <fog_pars_fragment>

      #ifdef MOLTEN
      ${molten}
      #else
      #include <common>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      #endif
      #ifdef FROZEN

      float fracture(vec2 p) {
        vec2 cell = floor(p), local = fract(p);
        float first = 8., second = 8.;
        for (int j = -1; j <= 1; j++)
          for (int i = -1; i <= 1; i++) {
            vec2 neighbor = vec2(float(i), float(j));
            vec2 key = cell + neighbor;
            vec2 jitter = fract(
                sin(vec2(dot(key, vec2(31.7, 57.1)), dot(key, vec2(13.5, 71.9)))) * 4138.7);
            vec2 delta = neighbor + .18 + .64 * jitter - local;
            float d = dot(delta, delta);
            second = min(second, max(first, d));
            first = min(first, d);
          }
        return second - first;
      }
      #endif
      #if !defined(MOLTEN) && !defined(FROZEN)
      uniform vec3 rainGround;
      ${rainBandShader}
      ${rainShader}
      #endif

      void main() {
        float depth = max(waterDepth, 0.);
        vec2 p = riverPoint;
      #ifdef MOLTEN
        if (waterDepth <= .001) discard;
        float cooledRim = 1. - smoothstep(.02, .38, depth);
        vec3 color = moltenPool(p, time, cooledRim, deepTint, shallowTint, foamTint).rgb;
        float opacity = 1.;
      #elif defined(FROZEN)
        if (waterDepth <= .001) discard;
        vec2 point = surfacePoint.xz;
        float veil = texture2D(fineWaveMap, point * .031).g;
        float bankFrost = 1. - smoothstep(.05, 1.2, depth);
        vec2 sheet = mat2(.90, .44, -.44, .90) * point * vec2(.16, .38);
        float seam =
            fracture(sheet + .12 * sin(point.yx * .61) + .026 * sin(point.yx * 2.17));
        float edge = (1. - smoothstep(.006, .022 + fwidth(seam) * .7, seam)) *
                     smoothstep(.25, .61, veil);

        vec3 scatter =
            mix(vec3(.14, .34, .44), vec3(.46, .68, .74), veil * .65 + bankFrost * .35);
        scatter =
            mix(scatter, vec3(.78, .89, .91), bankFrost * (.48 + .42 * veil) + edge * .43);
        vec3 illumination = vec3(.07);
      #if NUM_HEMI_LIGHTS > 0
        illumination += .48 * hemisphereLights[0].skyColor;
      #endif
      #if NUM_DIR_LIGHTS > 0
        illumination += .32 * directionalLights[0].color * getShadowMask();
      #endif
        vec3 color = scatter * illumination;
        float opacity = 1.;
      #else
        const mat2 turn = mat2(.60, .80, -.80, .60);
        vec2 current = vec2(0., time);
        vec3 eddy = texture2D(waveMap, (p - current * .28) * .070).rgb * 2. - 1.;
        vec3 primary =
            texture2D(waveMap, (p - current * .64) * .14 + eddy.rg * .018).rgb * 2. - 1.;
        vec3 secondary =
            texture2D(fineWaveMap, turn * ((p - current * .87) * .19)).rgb * 2. - 1.;
        float shelf = 1. - smoothstep(.10, 1.20, depth);
        float sandShelf = max(0., bedMaterial) * shelf,
              riffle = max(0., -bedMaterial) * shelf;
        vec2 localSlope = (eddy.rg * .055 + primary.rg * .18 +
                           (secondary.rg * turn) * (.066 + .093 * riffle)) *
                          (1. - .62 * sandShelf);

        // Convert slopes from river coordinates back to world space as the current turns.
        vec2 dx = dFdx(surfacePoint.xz), dz = dFdy(surfacePoint.xz);
        float det = dx.x * dz.y - dx.y * dz.x;
        vec2 dh = vec2(dot(dFdx(p), localSlope), dot(dFdy(p), localSlope));
        vec2 slopes =
            abs(det) > .000001
                ? clamp(vec2(dz.y * dh.x - dx.y * dh.y, dx.x * dh.y - dz.x * dh.x) / det,
                        -.48, .48)
                : vec2(0.);

        vec3 impact = vec3(0.);
        float localRain = rainGround.y * rainCoverage(surfacePoint.xz);
        if (localRain > .001) {
          float footprint = 1.25 * max(length(dx), length(dz));
          impact = rainRipples(surfacePoint.xz * 1.25, footprint, rainGround.z, localRain) *
                   smoothstep(.005, .11, depth);
          slopes += .13 * impact.xy;
        }

        // A low viewing angle hides the riverbed and brings out the reflection.
        vec3 normal = normalize(vec3(slopes.x, 1., slopes.y));
        vec3 eye = normalize(cameraPosition - surfacePoint);
        float angle = clamp(dot(normal, eye), .01, 1.);
        float travel = depth / sqrt(.44 + .56 * angle * angle);
        float absorption = 1. - exp(-(1.16 - .40 * sandShelf) * travel);
        float mirrorWeight = mix(.004, .045, smoothstep(.09, 1.35, depth));
        mirrorWeight =
            mix(mirrorWeight, .10, pow(1. - angle, 3.)) * smoothstep(0., .17, depth);
        mirrorWeight *= 1. - .82 * max(localRain, rainGround.x * .35);
        if (!captures) mirrorWeight = 0.;

        vec3 reflected = vec3(0.);
        if (captures) {
          vec3 rayDelta = reflect(-eye, normal) - reflect(-eye, vec3(0., 1., 0.));
          vec2 offset =
              (viewMatrix * vec4(rayDelta, 0.)).xy * clamp(1.7 / reflectedUV.w, .012, .17);
          vec2 uv = reflectedUV.xy / reflectedUV.w + offset * smoothstep(.015, .4, depth);
          vec2 blur = vec2(.004, .006) * (.65 + localRain);
          reflected = (.4 * texture2D(reflection, uv).rgb +
                       .15 * (texture2D(reflection, uv + blur).rgb +
                              texture2D(reflection, uv - blur).rgb +
                              texture2D(reflection, uv + vec2(blur.x, -blur.y)).rgb +
                              texture2D(reflection, uv + vec2(-blur.x, blur.y)).rgb)) *
                      vec3(.52, .77, .97);
        }
        // The framebuffer already contains the lit bed and submerged stones.
        float opacity = absorption * (1. - mirrorWeight) + mirrorWeight;

        vec3 scatter = mix(shallowTint, deepTint, smoothstep(.10, 1.65, travel));
        float tilt = dot(primary.rg + secondary.rg * .37, vec2(.8, .6));
        float crest = smoothstep(.22, .55, tilt);
        scatter += foamTint * riffle * .15 * smoothstep(.35, .71, tilt) *
                   smoothstep(.04, .26, depth);
        float shallows = (1. - smoothstep(.09, .76, depth)) * smoothstep(.01, .17, depth);
        scatter += vec3(.021, .047, .043) * crest +
                   vec3(.012, .068, .075) * shallows * smoothstep(.13, .54, tilt);
        vec3 illumination = vec3(.09);
      #if NUM_HEMI_LIGHTS > 0
        illumination += .52 * hemisphereLights[0].skyColor;
      #endif
        vec3 highlight = vec3(0.);
      #if NUM_DIR_LIGHTS > 0

        vec3 lightDir =
            transformNormalByInverseViewMatrix(directionalLights[0].direction, viewMatrix);
        vec3 direct = directionalLights[0].color * getShadowMask();
        illumination += direct * (.10 + .32 * max(dot(normal, lightDir), 0.));
        highlight = .037 * direct *
                    pow(max(dot(normal, normalize(eye + lightDir)), 0.), 32.) *
                    (1. - .70 * localRain);
      #endif
        vec3 color = (scatter * illumination * absorption * (1. - mirrorWeight) +
                      reflected * mirrorWeight) /
                         max(opacity, .0001) +
                     highlight;
        color *= 1. + .12 * min(0., impact.z);
        color += vec3(.06, .11, .12) * illumination * max(0., impact.z);
      #endif
        gl_FragColor = vec4(color, opacity);
      #include <fog_fragment>
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = !lava;
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = riverLevel;
  mesh.renderOrder = 1;

  if (reflector && mirror) {
    const size = new THREE.Vector2();
    const viewProjection = new THREE.Matrix4();
    const lastProjection = new THREE.Matrix4();
    const frustum = new THREE.Frustum();
    const lastEye = new THREE.Vector3();
    const lastOrientation = new THREE.Quaternion();
    let lastTime = -Infinity;

    mesh.onBeforeRender = (renderer, scene, camera, _geometry, _material, group) => {
      uniforms.captures.value = camera instanceof THREE.PerspectiveCamera;
      if (!uniforms.captures.value) return;
      const time = uniforms.time.value;
      const elapsed = time - lastTime;

      if (
        elapsed >= 0 &&
        elapsed < 0.13 &&
        lastProjection.equals(camera.projectionMatrix) &&
        lastEye.distanceToSquared(camera.position) < 9 &&
        camera.quaternion.angleTo(lastOrientation) < 0.13
      )
        return;

      frustum.setFromProjectionMatrix(
        viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      );
      if (!waterBounds.some((box) => frustum.intersectsBox(box))) return;
      renderer.getDrawingBufferSize(size);
      const scale = Math.min(0.45, 600 / size.x, 420 / size.y);
      reflector
        .getRenderTarget()
        .setSize(Math.max(1, Math.round(size.x * scale)), Math.max(1, Math.round(size.y * scale)));
      reflector.matrixWorld.copy(mesh.matrixWorld);
      mesh.visible = false;

      const pendingShadow = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = false;

      try {
        reflector.onBeforeRender(renderer, scene, camera, geometry, mirror, group);
        lastTime = time;
        lastEye.copy(camera.position);
        lastOrientation.copy(camera.quaternion);
        lastProjection.copy(camera.projectionMatrix);
      } finally {
        mesh.visible = true;
        renderer.shadowMap.needsUpdate = pendingShadow;
      }
    };
  }

  return {
    mesh,
    animate(seconds: number) {
      uniforms.time.value = seconds;
    },
    dispose() {
      reflector?.dispose();
      material.dispose();
      geometry.dispose();
    },
  };
}
