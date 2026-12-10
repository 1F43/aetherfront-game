// Dirt and wear follow the wheel tracks across a bridge deck.

import * as THREE from 'three';

export function applyBridgeWear(material: THREE.MeshStandardMaterial, soil: string, wood: boolean) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const earth = new THREE.Color(soil);
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.bridgeEarth = { value: earth };
    shader.vertexShader =
      'attribute vec4 bridgeSurface; varying vec4 crossing;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ncrossing=bridgeSurface;',
      );

    shader.fragmentShader =
      'uniform vec3 bridgeEarth; varying vec4 crossing;\n' +
      shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
          #include <roughnessmap_fragment>
          {
            vec2 trafficUV = crossing.xy;
            float soilPatch = paintNoise(trafficUV * vec2(1.23, 2.7));
            float grit = paintNoise(trafficUV * vec2(6.5, 12.));
            float mottle = .72 * soilPatch + .28 * grit;
            float wander = .095 * (paintNoise(vec2(crossing.x * .65, 3.)) - .5);
            float lateral = abs(crossing.y + wander);
            float tracks = 1. - smoothstep(.055, .24, abs(lateral - .43) + .13 * (grit - .5));
            float verge = smoothstep(.70, .98, lateral + .14 * (soilPatch - .5));
            float entry = 1. - smoothstep(.18, 2.7 + 1.5 * soilPatch, crossing.w);
            float walkingFace = (1. - smoothstep(.015, .13, abs(crossing.z))) *
                                smoothstep(.50, .85, grainNormal.y);
            float deposit = smoothstep(.25, .62, mottle + .17 * entry);
            float earthCover = walkingFace * deposit *
                               (entry * (.53 + .31 * tracks) + .51 * tracks + .31 * verge + .08);
            vec3 soilColor = bridgeEarth * mix(vec3(.23, .19, .15), vec3(.65, .55, .43), mottle);
            diffuseColor.rgb = mix(diffuseColor.rgb, soilColor, clamp(earthCover, 0., .92));
            float damp = (1. - smoothstep(-.33, .20, crossing.z)) * (.10 + .27 * soilPatch);
            diffuseColor.rgb *= 1. - damp * (1. - walkingFace);
            ${
              wood
                ? `
                  float split = paintNoise(vec2(crossing.x * 28. + .45 * grit, crossing.y * 2.1));
                  float fissure = smoothstep(.68, .88, split) * smoothstep(.44, .70, soilPatch);
                  diffuseColor.rgb *= 1. - walkingFace * fissure * .42;
                `
                : `
                  vec2 sett = trafficUV * vec2(2.3, 2.7) + .075 * vec2(grit, soilPatch);
                  sett.y += .5 * mod(floor(sett.x), 2.);
                  vec2 joints = .5 - abs(fract(sett) - .5);
                  float seam = 1. - smoothstep(.012, .055, min(joints.x, joints.y));
                  diffuseColor.rgb *= 1. - walkingFace * seam * (.12 + .23 * deposit);
                `
            }
            roughnessFactor -= walkingFace * tracks * (1. - earthCover) * .13;
          }
        `,
      );
  };

  material.customProgramCacheKey = () => key + '/bridge-wear/' + wood;
}
