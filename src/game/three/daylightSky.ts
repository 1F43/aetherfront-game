// Bake the cloud shapes and light the sky for the current weather.

import * as THREE from 'three';
import type { BattleLighting } from './battleLighting';
import type { BattleWeather } from '../weather';
import { cloudVolume } from './cloudVolume';

function cloudBillows() {
  const size = 64,
    cells = 6,
    radius = size / cells;
  const data = new Uint8Array(size ** 3);
  let seed = 1729;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  for (let z = 0; z < cells; z++)
    for (let y = 0; y < cells; y++)
      for (let x = 0; x < cells; x++) {
        const cx = (x + random()) * radius;
        const cy = (y + random()) * radius;
        const cz = (z + random()) * radius;

        for (let k = Math.ceil(cz - radius); k <= cz + radius; k++) {
          for (let j = Math.ceil(cy - radius); j <= cy + radius; j++) {
            const yz = (k - cz) ** 2 + (j - cy) ** 2;
            const row = (((k + size) % size) * size + ((j + size) % size)) * size;
            for (let i = Math.ceil(cx - radius); i <= cx + radius; i++) {
              const puff = 1 - (yz + (i - cx) ** 2) / (radius * radius);
              const index = row + ((i + size) % size);
              data[index] = Math.max(data[index], Math.round(255 * puff));
            }
          }
        }
      }

  const texture = new THREE.Data3DTexture(data, size, size, size);
  texture.format = THREE.RedFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  return texture;
}

function bakeClouds(renderer: THREE.WebGLRenderer, offset: number) {
  const target = new THREE.WebGLRenderTarget(512, 512, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });

  const material = new THREE.ShaderMaterial({
    uniforms: { offset: { value: offset } },
    vertexShader: `
      varying vec2 at;

      void main() {
        at = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }
    `,
    fragmentShader: `
      varying vec2 at;
      uniform float offset;

      float hash(vec2 p) {
        vec3 v = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
        v += dot(v, v.yzx + 33.33);
        return fract((v.x + v.y) * v.z);
      }

      float noise(vec2 uv, float cells) {
        vec2 p = uv * cells + offset, i = floor(p), f = fract(p);
        f = f * f * (3. - 2. * f);
        return mix(mix(hash(mod(i, cells)), hash(mod(i + vec2(1, 0), cells)), f.x),
                   mix(hash(mod(i + vec2(0, 1), cells)), hash(mod(i + 1., cells)), f.x), f.y);
      }

      float banks(vec2 p) {
        return .50 * noise(p, 8.) + .28 * noise(p, 16.) + .14 * noise(p, 32.) +
               .08 * noise(p, 64.);
      }

      void main() {
        vec2 curl = vec2(noise(at, 4.), noise(at + .43, 4.)) * .08;
        vec2 p = at + curl;
        gl_FragColor = vec4(banks(p), banks(at + .37), 0., 1.);
      }
    `,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  const scene = new THREE.Scene();
  scene.add(quad);
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(previous);
  quad.geometry.dispose();
  material.dispose();

  return target;
}

export function createDaylightSky(
  renderer: THREE.WebGLRenderer,
  lighting: BattleLighting,
  weather: BattleWeather,
  width: number,
  depth: number,
) {
  const target = bakeClouds(renderer, weather.offset);
  const billows = cloudBillows();
  const uniforms = {
    billows: { value: billows },
    domeCenter: { value: new THREE.Vector2(width / 2, depth / 2) },
    radius: { value: Math.max(118, Math.hypot(width, depth) * 0.94) },
    field: { value: target.texture },
    horizon: { value: lighting.fog.color },
    zenith: { value: lighting.zenith },
    lightDirection: { value: lighting.direction },
    sun: { value: lighting.sunDirection },
    moon: { value: lighting.moonDirection },
    orbit: { value: 0 },
    lightColor: { value: lighting.key.color },
    daylight: { value: lighting.dayAmount },
    directLight: { value: 1 },
    wind: { value: new THREE.Vector2(Math.cos(weather.windAngle), Math.sin(weather.windAngle)) },
    scale: { value: 0.22 * weather.scale },
    stretch: { value: weather.climate.stretch },
    travel: { value: 0 },
    cover: { value: 0 },
    overcast: { value: 0 },
    flash: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 ray;

      void main() {
        ray = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      varying vec3 ray;
      ${cloudVolume}
      uniform vec3 horizon, zenith, lightDirection, lightColor, sun, moon;
      uniform float daylight, directLight, overcast, flash, orbit;

      vec4 lowClouds(vec3 origin, vec3 dir, float sunFacing) {
        vec2 segment = cloudInterval(origin, dir);
        float start = segment.x, path = segment.y - start;
        if (path <= 0.) return vec4(0.);
        float samples = clamp(ceil(path / 1.55), 12., 64.);
        float stride = path / samples;
        float jitter =
            fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        float remaining = 1.;
        vec3 color = vec3(0.);
        vec3 ambient = mix(zenith, horizon, .54) * (.57 - .20 * overcast);
        vec3 sunlight =
            lightColor * (.065 + 1.54 * daylight) * (1. - .67 * overcast) * directLight;
        float silver = 1. + .75 * pow(sunFacing, 9.);
        for (int i = 0; i < 64; i++) {
          if (float(i) >= samples || remaining < .015) break;
          float d = start + (float(i) + .15 + .70 * jitter) * stride;
          vec3 p = origin + d * dir;
          float density = cloudDensity(p);
          if (density > .002) {
            float optical = .38 * density + cloudDensity(p + lightDirection * 2.8) +
                            1.25 * cloudDensity(p + lightDirection * 8.);
            float direct = exp(-1.38 * optical);
            float height = clamp((length(p) - radius - base) / thickness, 0., 1.);
            vec3 lit =
                ambient * (.85 + .55 * height) + sunlight * (.12 * height + silver * direct);
            float alpha = 1. - exp(-.34 * density * stride);
            color += remaining * alpha * lit;
            remaining *= 1. - alpha;
          }
        }
        float opacity = 1. - remaining;
        float aerial = 1. - exp(-start * (.0028 + .0025 * overcast));
        color = mix(color, horizon * opacity, aerial);
        return vec4(color, opacity) * smoothstep(-.05, .045, dir.y);
      }

      float starHash(vec2 p) {
        vec3 h = fract(p.xyx * vec3(.1031, .1030, .0973));
        h += dot(h, h.yzx + 33.33);
        return fract((h.x + h.y) * h.z);
      }

      vec3 starlight(vec3 dir) {
        vec3 pole = normalize(vec3(.291, .79, -.54));
        vec3 r = dir * cos(orbit) - cross(pole, dir) * sin(orbit) +
                 pole * dot(pole, dir) * (1. - cos(orbit));
        vec3 axes = abs(r);
        float major = max(axes.x, max(axes.y, axes.z));
        vec2 face;
        float faceId;
        if (major == axes.x) {
          face = r.yz;
          faceId = sign(r.x);
        } else if (major == axes.y) {
          face = r.zx;
          faceId = 2. * sign(r.y);
        } else {
          face = r.xy;
          faceId = 3. * sign(r.z);
        }
        vec2 grid = face / major * 56.;
        vec2 cell = floor(grid) + faceId * vec2(173., 61.);
        float magnitude = starHash(cell + 29.);
        vec2 center = .19 + .62 * vec2(starHash(cell + 7.), starHash(cell + 36.));
        float d = length(fract(grid) - center);
        float radius = .029 + .052 * pow(magnitude, 3.);
        float aa = clamp(length(fwidth(r)) * 36. / major, .018, .14);
        float point = (1. - smoothstep(radius - aa, radius + aa, d)) * min(1., radius / aa);
        float glow = .12 * exp(-d * d / .018) * smoothstep(.94, 1., magnitude);
        return mix(vec3(.66, .80, 1.), vec3(1., .85, .64), starHash(cell + 85.)) *
               (point + glow) * step(.74, starHash(cell + 14.)) *
               (.22 + 1.65 * pow(magnitude, 3.));
      }

      void main() {
        vec3 dir = normalize(ray);
        float elevation = max(dir.y, 0.);
        float air = 1. - exp(-3.6 * elevation);
        float facing = max(dot(dir, sun), 0.);
        float twilight = 1. - smoothstep(.02, .42, abs(sun.y));
        vec3 upper = zenith * mix(vec3(1.), vec3(.52, .75, 1.10), daylight * (1. - overcast));
        vec3 sky = mix(horizon, upper, air);
        float bandHeight = (elevation - .10) / .095;
        float belt = exp(-bandHeight * bandHeight);
        sky += twilight * (1. - overcast) * belt *
               mix(vec3(.095, .027, .061), vec3(.43, .135, .034), pow(facing, 3.));
        float night = 1. - smoothstep(-.19, -.014, sun.y);
        sky += starlight(dir) * night * smoothstep(-.016, .11, dir.y);
        float sunDist = length(dir - sun), moonDist = length(dir - moon);
        vec3 sunTint =
            mix(vec3(1., .54, .24), vec3(1., .93, .70), smoothstep(.02, .34, sun.y));
        float sunDisc = 1. - smoothstep(.018, .021, sunDist);
        sky += sunTint *
               (4.6 * sunDisc + .78 * exp(-sunDist * 28.) + .22 * exp(-sunDist * 5.)) *
               smoothstep(-.055, .012, sun.y);
        vec3 right = normalize(cross(vec3(0., 1., 0.), moon));
        vec2 face = vec2(dot(dir, right), dot(dir, cross(moon, right))) / .026;
        float disc = 1. - smoothstep(.024, .027, moonDist);
        float relief = sqrt(max(0., 1. - dot(face, face)));
        float phase = smoothstep(-.13, .56, relief * .73 - face.x * .66 + face.y * .12);
        float maria = texture2D(field, face * .095 + .39).g;
        vec3 moonTint = vec3(.69, .82, 1.);
        float moonrise = smoothstep(-.05, .01, moon.y);
        sky = mix(sky, moonTint * (.06 + phase * (.51 + .70 * smoothstep(.29, .71, maria))),
                  disc * moonrise);
        sky += moonTint * .16 * exp(-moonDist * 20.) * moonrise;
        vec3 eye = domePosition(cameraPosition);
        if (dir.y > -.05) {
          vec3 cirrus = eye + dir * max(0., sphereHits(eye, dir, 48.).y);
          vec2 high = domeUV(cirrus, length(cirrus)) * scale / 48.;
          high = high * vec2(.43, 2.) - vec2(travel * .34, .19);
          high.y += .12 * texture2D(field, high * .47).r;
          float strands = texture2D(field, high * vec2(1.4, 3.1)).r;
          float veil = smoothstep(.48, .77, texture2D(field, high).g) *
                       (.44 + .56 * strands) * (.16 + .24 * cover) *
                       smoothstep(-.02, .14, dir.y);
          sky = mix(sky, mix(horizon, lightColor * (.09 + daylight), .55), veil);
          vec4 cloud = lowClouds(eye, dir, max(dot(dir, lightDirection), 0.));
          sky = sky * (1. - cloud.a) + cloud.rgb;
          sky += vec3(.31, .38, .55) * flash * (.20 + .80 * cloud.a);
        }
        float dip = sqrt(2. * max(.25, cameraPosition.y) / 520.);
        sky = mix(horizon, sky, smoothstep(-dip - .018, -dip + .024, dir.y));
        gl_FragColor = vec4(sky, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;

  function update(seconds: number, flash = weather.flash) {
    uniforms.daylight.value = lighting.dayAmount;
    uniforms.directLight.value = lighting.key.shadow.intensity;
    uniforms.orbit.value = lighting.orbitAngle;
    uniforms.travel.value = seconds * 0.0045 * weather.windSpeed;
    uniforms.cover.value = weather.current.cover;
    uniforms.overcast.value = weather.current.overcast;
    uniforms.flash.value = flash;
  }

  update(0);
  return {
    mesh,
    update,
    dispose() {
      target.dispose();
      billows.dispose();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
