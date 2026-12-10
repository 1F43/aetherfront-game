// Add surface grain and wear to the materials used by battlefield models.

import type * as THREE from 'three';

type Surface =
  'stone' | 'outcrop' | 'wood' | 'cloth' | 'steel' | 'roof' | 'foliage' | 'plaster' | 'atlas';

export function paintMaterial<T extends THREE.MeshStandardMaterial | THREE.MeshLambertMaterial>(
  material: T,
  surface: Surface,
  accent?: THREE.Color,
  apparel = false,
) {
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    if (accent) shader.uniforms.paintAccent = { value: accent };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 paintedPosition, paintedNormal;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\npaintedPosition=position; paintedNormal=normal;',
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `
          #include <common>
          varying vec3 paintedPosition, paintedNormal;
          ${accent ? 'uniform vec3 paintAccent;' : ''}

          float paintHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }

          float paintNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            vec2 u = f * f * (3. - 2. * f);
            return mix(mix(paintHash(i), paintHash(i + vec2(1., 0.)), u.x),
                       mix(paintHash(i + vec2(0., 1.)), paintHash(i + 1.), u.x), u.y);
          }

          float masonryPaint(vec2 p) {
            p *= vec2(3.26, 4.65);
            p.x += mod(floor(p.y), 2.) * .5;
            vec2 cell = floor(p);
            vec2 brick = fract(p);
            float seam = min(min(brick.x, 1. - brick.x), min(brick.y, 1. - brick.y));
            float rim = smoothstep(.028, .08, seam) * (1. - smoothstep(.08, .18, seam));
            float joint = 1. - smoothstep(.012, .045, seam);
            return (paintHash(cell) - .5) * .18 + rim * .13 - joint * .23;
          }

          float oakPaint(vec2 p) {
            float grain = sin(p.x * 55. + sin(p.y * 4.8 + p.x * 6.) * 1.5);
            float vein = sin(p.x * 104. + sin(p.y * 8.4) * 1.3);
            return grain * .034 + vein * .019 - smoothstep(.64, .95, grain) * .074;
          }

          float clothPaint(vec2 p) {
            float thread = sin(p.x * 108.) * sin(p.y * 103.);
            return thread * .024 + sin(p.x * 17. + sin(p.y * 8.5) * .78) * .035;
          }
        `,
      )
      .replace(
        '#include <map_fragment>',
        `
          ${
            accent
              ? `
                vec4 atlas = texture2D(map, vMapUv);
                float accentMask = smoothstep(.68, .93, atlas.a);
                float shade = max(atlas.r, max(atlas.g, atlas.b));
                vec3 colorInk = paintAccent * mix(.47, 1.33, shade) + pow(shade, 2.8) * .073;
                diffuseColor.rgb *= mix(atlas.rgb, colorInk, accentMask);
              `
              : '#include <map_fragment>'
          }

          vec3 grainNormal = normalize(paintedNormal);
          vec3 face = abs(grainNormal);
          vec2 side = vec2(mix(paintedPosition.z, paintedPosition.x, step(face.x, face.z)),
                           paintedPosition.y);
          vec2 surfaceUV = mix(side, paintedPosition.xz, smoothstep(.62, .9, face.y));

          float broad = paintNoise(surfaceUV * 3.7 + paintedPosition.y * .6);
          float flecks = paintNoise(surfaceUV * 23. + broad * .31);
          float topLight = smoothstep(.12, .97, grainNormal.y);
          float marks = (broad - .51) * .13 + (flecks - .5) * .044 + topLight * .075;
          ${surface === 'stone' ? 'marks += masonryPaint(surfaceUV)*.87;' : ''}
          ${
            surface === 'outcrop'
              ? `
                vec3 p = paintedPosition;
                vec2 bedding = vec2(p.x * .78 + p.z * .63, p.y + .14 * p.x - .09 * p.z);
                float grain = paintNoise(bedding * vec2(5., 21.));
                float strata = bedding.y * 6.2 + .56 * paintNoise(bedding * 2.7) + .16 * grain;
                float parting = 1. - smoothstep(.015, .14, abs(fract(strata) - .5));
                float lamina = paintNoise(vec2(bedding.x * 1.3, strata * 2.3));
                float fault =
                    abs(fract(bedding.x * 1.9 + p.y * .24 + .22 * paintNoise(bedding * 3.)) - .5);
                marks += (lamina - .5) * .54 + (grain - .5) * .21 - parting * (.14 + .17 * broad) -
                         (1. - smoothstep(.008, .038, fault)) * (1. - topLight) * .28;
                diffuseColor.rgb *= mix(vec3(.80, .87, .97), vec3(1.14, 1.06, .92), lamina);
              `
              : ''
          }
          ${surface === 'wood' ? 'marks += oakPaint(surfaceUV);' : ''}
          ${surface === 'cloth' ? 'marks += clothPaint(surfaceUV);' : ''}
          ${surface === 'steel' ? 'marks += topLight*.095 + sin(surfaceUV.y*101.)*.022;' : ''}
          ${surface === 'roof' ? 'marks += masonryPaint(side*vec2(1., .8))*.89;' : ''}
          ${surface === 'foliage' ? 'diffuseColor.rgb *= mix(vec3(.88,.97,.91),vec3(1.10,1.06,.87),broad*topLight); marks += (broad-.42)*.18 + topLight*.11;' : ''}
          ${surface === 'plaster' || surface === 'stone' ? 'diffuseColor.rgb *= mix(vec3(.81,.83,.77),vec3(1.06,1.02,.96),smoothstep(-.06,.63,paintedPosition.y+(broad-.5)*.17));' : ''}
          ${
            surface === 'atlas'
              ? `
                ${
                  accent && apparel
                    ? `
                  marks += accentMask * clothPaint(surfaceUV*1.7) +
                           (1.-accentMask) * (topLight*.10 + sin(surfaceUV.y*91.)*.016);
                `
                    : `
                      vec3 pigment = diffuseColor.rgb;
                      float warm = smoothstep(.035, .18, pigment.r - pigment.b);
                      float leaf = smoothstep(.016, .18, pigment.g - pigment.r);
                      float tile = ${accent ? 'accentMask * smoothstep(.23, .72, face.y)' : '0.'};
                      float basePatina =
                          (1. - smoothstep(-.12, .49, paintedPosition.y + .13 * (broad - .5))) *
                          (1. - topLight);
                      diffuseColor.rgb *= mix(vec3(1.), vec3(.83, .87, .77), basePatina);
                      marks += warm * oakPaint(surfaceUV * 1.2) + leaf * (broad - .41) * .19 +
                               tile * masonryPaint(side * 1.8) * .78;
                    `
                }
              `
              : ''
          }
          float lod = 1. - smoothstep(.035, .13, length(fwidth(surfaceUV)));
          diffuseColor.rgb =
              mix(diffuseColor.rgb,
                  vec3(dot(diffuseColor.rgb, vec3(.25, .62, .13))) * vec3(1.06, 1.01, .91), .085);
          diffuseColor.rgb *= (1. + marks * mix(.57, 1., lod)) *
                              mix(vec3(.98, .99, 1.04), vec3(1.07, 1.035, .95), topLight);
        `,
      );
  };

  material.customProgramCacheKey = () =>
    previousKey + '|paint/' + surface + '/' + Boolean(accent) + '/' + apparel;
  return material;
}
