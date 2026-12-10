// Map stonework and roof tiles onto the faces of village buildings.

import * as THREE from 'three';
import stoneUrl from '../../assets/terrain/limestone.jpg';
import slateUrl from '../../assets/terrain/slate-tiles.jpg';
import { paintMaterial } from './paintedMaterial';
import { windowGlass, windowStep } from './villageFacade';

type Finish = 'keep' | 'village' | 'stone' | 'bridgeStone' | 'slate';

export function architecturePaint(manager?: THREE.LoadingManager, anisotropy = 1) {
  const loader = new THREE.TextureLoader(manager);
  const lamplight = { value: 0 };
  const pane = { value: new THREE.Color(windowGlass) };
  const stepStone = { value: new THREE.Color(windowStep) };

  const [stone, slate] = [stoneUrl, slateUrl].map((url) => {
    const texture = loader.load(url);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, anisotropy);

    return texture;
  });

  return {
    setDaylight(day: number) {
      lamplight.value = 1 - THREE.MathUtils.smoothstep(day, 0.04, 0.89);
    },
    apply(material: THREE.MeshStandardMaterial, finish: Finish, scale = 1, accent?: THREE.Color) {
      paintMaterial(material, 'plaster');
      const compile = material.onBeforeCompile;
      const key = material.customProgramCacheKey();
      material.onBeforeCompile = (shader, renderer) => {
        compile.call(material, shader, renderer);
        shader.uniforms.limestone = { value: stone };
        shader.uniforms.roofTiles = { value: slate };
        shader.uniforms.buildingScale = { value: scale };
        if (accent) shader.uniforms.livery = { value: accent };

        if (finish === 'village') {
          shader.uniforms.lamplight = lamplight;
          shader.uniforms.windowGlass = pane;
          shader.uniforms.windowStep = stepStone;
          shader.vertexShader =
            'uniform vec3 windowGlass, windowStep; varying vec2 windowGlow;\n' +
            shader.vertexShader.replace(
              '#include <color_vertex>',
              `
                #include <color_vertex>
                windowGlow = vec2(0.);
                #ifdef USE_COLOR
                float occupied = 1.;
                #ifdef USE_INSTANCING
                vec2 address = floor(instanceMatrix[3].xz * 2.);
                occupied = step(2., mod(dot(address, vec2(7., 11.)), 9.));
                #endif
                windowGlow = occupied * (1. - step(vec2(.0005), vec2(distance(color.rgb, windowGlass),
                                                                     distance(color.rgb, windowStep))));
                #endif
              `,
            );

          shader.fragmentShader =
            'uniform float lamplight; varying vec2 windowGlow;\n' +
            shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `
                #include <emissivemap_fragment>
                float doorstep = windowGlow.y * (1. - smoothstep(.57, 1.14, paintedPosition.z));
                totalEmissiveRadiance += lamplight * (windowGlow.x * vec3(1.43, .68, .20) +
                                                      doorstep * vec3(.18, .078, .021));
              `,
            );
        }

        shader.fragmentShader =
          'uniform sampler2D limestone, roofTiles; uniform float buildingScale; uniform vec3 livery;\n' +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            `
              #include <color_fragment>
              vec3 pigment = diffuseColor.rgb;
              float lum = dot(pigment, vec3(.24, .62, .14));
              float chroma = max(max(pigment.r, pigment.g), pigment.b) -
                             min(min(pigment.r, pigment.g), pigment.b);
              float grey = 1. - smoothstep(.14, .39, chroma / max(lum, .025));
              vec3 at = paintedPosition * buildingScale;
              vec2 wallUV = vec2(abs(grainNormal.x) > abs(grainNormal.z) ? at.z : at.x, at.y);
              vec2 stoneUV = mix(wallUV, at.xz, smoothstep(.78, .99, abs(grainNormal.y)));
              float pale = smoothstep(.055, .28, lum);

              float roof = ${
                finish === 'slate'
                  ? '1.'
                  : finish === 'keep'
                    ? 'smoothstep(.035,.115,pigment.b-pigment.r) * smoothstep(.012,.08,pigment.b-pigment.g)'
                    : finish === 'village'
                      ? 'smoothstep(.64,1.02,at.y)*smoothstep(.18,.38,grainNormal.y)*(1.-smoothstep(.92,.99,grainNormal.y))'
                      : '0.'
              };
              float blocks = ${finish === 'stone' || finish === 'bridgeStone' ? '1.' : finish === 'slate' ? '0.' : 'grey * smoothstep(.025,.10,lum)'};

              vec3 limestoneFace = texture2D(limestone, stoneUV * vec2(.54, .91)).rgb;
              vec3 slateFace = texture2D(roofTiles, wallUV * vec2(.63, 1.12)).rgb;
              vec3 limewash = vec3(.46, .41, .33);
              vec3 masonry = ${
                finish === 'bridgeStone'
                  ? 'pigment*(.64+1.35*dot(limestoneFace,vec3(.25,.62,.13)))'
                  : finish === 'stone'
                    ? 'limestoneFace*(.67+1.05*pale)'
                    : 'mix(limewash,limestoneFace,.43)*(.58+.83*pale)*(.94+.10*broad)'
              };

              float damp =
                  (1. - smoothstep(-.10, .46, at.y + .13 * (broad - .5))) * (.26 + .54 * broad);
              masonry *= mix(vec3(1.), vec3(.61, .72, .53), damp);
              vec3 washed = mix(pigment, pigment * vec3(.89, .85, .78) + vec3(.079, .063, .042),
                                smoothstep(.095, .41, lum));
              float timber =
                  smoothstep(.022, .12, pigment.r - pigment.g) * (1. - smoothstep(.27, .55, lum));
              vec3 oak =
                  vec3(.31, .22, .15) * (.33 + 1.55 * sqrt(max(lum, 0.))) * (.92 + .13 * broad);
              washed = mix(washed, oak, timber * ${finish === 'keep' ? '.83' : '.42'});
              vec3 painted = mix(washed, masonry, blocks);

              vec3 slateInk = vec3(.135, .175, .215);
              vec3 clayInk = vec3(.365, .205, .137);
              vec3 tile = mix(slateInk, clayInk, ${finish === 'keep' ? '0.' : 'smoothstep(.028,.17,pigment.r-pigment.b)'});
              tile *= (.90 + .16 * broad) * (.82 + .30 * pale) *
                      (.84 + .57 * dot(slateFace, vec3(.25, .62, .13)));
              float course = at.y * 7.8 + .075 * sin(wallUV.x * 6.4 + .8 * at.y);
              float joint = fract(wallUV.x * 2.85 + .47 * floor(course));
              float overlap = 1. - smoothstep(.025, .16, fract(course));
              float grout =
                  (1. - smoothstep(.012, .07, joint)) * (1. - smoothstep(.48, .9, fract(course)));
              float tileDetail = 1. - smoothstep(.11, .39, fwidth(course) + 2.85 * fwidth(wallUV.x));
              float tileTone =
                  paintHash(vec2(floor(wallUV.x * 2.85 + .47 * floor(course)), floor(course)));
              float inkSkip = smoothstep(.18, .61, broad + .19 * sin(wallUV.x * 11.));
              tile *= 1. + tileDetail * (.19 * (tileTone - .45) - (.15 + .18 * inkSkip) * overlap -
                                         .16 * grout);
              tile += tileDetail * inkSkip * .041 * tile *
                      (1. - smoothstep(.03, .13, abs(fract(course) - .17)));
              ${accent ? 'tile=mix(tile,livery*(.67+.33*pale),.045+.79*(1.-smoothstep(.06,.32,abs(grainNormal.y))));' : ''}
              diffuseColor.rgb = mix(painted, tile, roof);
            `,
          );
      };

      material.customProgramCacheKey = () => key + '/architecture/' + finish + Boolean(accent);
      material.roughness = 0.92;
      material.metalness = 0;
      return material;
    },
    dispose() {
      stone.dispose();
      slate.dispose();
    },
  };
}

export type ArchitecturePaint = ReturnType<typeof architecturePaint>;
