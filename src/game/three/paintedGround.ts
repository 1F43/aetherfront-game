// Bake the terrain colors into a texture and layer changing ground conditions over it.

import * as THREE from 'three';
import meadowUrl from '../../assets/terrain/meadow-grass.jpg';
import meadowBrushUrl from '../../assets/terrain/grass-strokes.png';
import earthUrl from '../../assets/terrain/soil.jpg';
import litterUrl from '../../assets/terrain/forest-floor.jpg';
import rockGrainUrl from '../../assets/terrain/mossy-rock.jpg';
import rainShader from './rainRipples.glsl?raw';
import rainBand from './rainBand.glsl?raw';
import { regionFor } from '../generateRealm';
import type { LevelData } from '../types';
import type { GroundConditions } from './groundConditions';

export const terrainPigments = {
  forest: { road: '#ae9673', rock: '#767a72', cap: '#6c8549', capAmount: 0.64, sand: 0 },
  winter: { road: '#9597a0', rock: '#78899a', cap: '#eaf5fc', capAmount: 1, sand: 0 },
  lava: { road: '#757281', rock: '#464e68', cap: '#565e75', capAmount: 0, sand: 0 },
  desert: { road: '#bc9464', rock: '#c28a60', cap: '#e2b779', capAmount: 0.39, sand: 1 },
  falls: { road: '#8b8070', rock: '#647977', cap: '#527450', capAmount: 0.65, sand: 0 },
  mountains: { road: '#8e8270', rock: '#596673', cap: '#8c927c', capAmount: 0.22, sand: 0 },
};

export function paintedGround(
  level: LevelData,
  anisotropy: number,
  manager: THREE.LoadingManager,
  routes: THREE.DataTexture,
  wearMap: THREE.DataTexture,
  gardens: THREE.DataTexture,
  conditions: GroundConditions,
) {
  const loader = new THREE.TextureLoader(manager);
  const [meadow, earth, litter, rockGrain] = [meadowUrl, earthUrl, litterUrl, rockGrainUrl].map(
    (url) => {
      const map = loader.load(url);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.anisotropy = anisotropy;

      return map;
    },
  );

  const brush = loader.load(meadowBrushUrl);
  brush.wrapS = brush.wrapT = THREE.RepeatWrapping;
  brush.anisotropy = anisotropy;
  const region = regionFor(level);
  const palette = terrainPigments[region];
  const hasMeadow = Number(region === 'forest' || region === 'falls' || region === 'mountains');
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: meadow,
    roughness: 0.96,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.meadowBrush = { value: brush };
    shader.uniforms.earthMap = { value: earth };
    shader.uniforms.litterMap = { value: litter };
    shader.uniforms.wearMap = { value: wearMap };
    shader.uniforms.routeMap = { value: routes };
    shader.uniforms.gardenMap = { value: gardens };
    shader.uniforms.mountainPaint = { value: Number(region === 'mountains') };
    shader.uniforms.villageGrid = { value: new THREE.Vector2(level.width, level.height) };
    shader.uniforms.rockGrainMap = { value: rockGrain };
    shader.uniforms.landSeed = { value: (level.landscapeSeed ?? 0) % 173 };
    shader.uniforms.forestPaint = { value: hasMeadow };
    shader.uniforms.roadTint = { value: new THREE.Color(palette.road) };
    shader.uniforms.stoneTint = { value: new THREE.Color(palette.rock) };
    shader.uniforms.capTint = { value: new THREE.Color(palette.cap) };
    shader.uniforms.capAmount = { value: palette.capAmount };
    shader.uniforms.sandRipples = { value: palette.sand };

    shader.vertexShader =
      `
        attribute vec4 coverage;
        attribute float sediment, hillSoil, flowerCover, roadShade, turfDensity;
        varying vec4 cover;
        varying float groundHeight, sandDeposit, soilPocket, smoothUp, bloom, shelter, sward;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
          #include <begin_vertex>
          cover = coverage;
          groundHeight = position.y;
          sandDeposit = sediment;
          soilPocket = hillSoil;
          smoothUp = normal.y;
          bloom = flowerCover;
          shelter = roadShade;
          sward = turfDensity;
        `,
      );

    shader.fragmentShader =
      `
        uniform sampler2D meadowBrush, earthMap, litterMap, wearMap, rockGrainMap, routeMap,
            gardenMap;
        uniform float landSeed, forestPaint, mountainPaint, sandRipples, capAmount;
        uniform vec3 roadTint, stoneTint, capTint;
        uniform vec2 villageGrid;
        varying vec4 cover;
        varying float groundHeight, sandDeposit, soilPocket, smoothUp, bloom, shelter, sward;

        float fieldHash(vec2 p) {
          return fract(sin(dot(p, vec2(37.19, 83.71))) * 19386.37);
        }

        float fieldNoise(vec2 p) {
          vec2 i = floor(p), t = fract(p);
          t = t * t * (3. - 2. * t);
          return mix(mix(fieldHash(i), fieldHash(i + vec2(1, 0)), t.x),
                     mix(fieldHash(i + vec2(0, 1)), fieldHash(i + 1.), t.x), t.y);
        }

        float petalMarks(vec2 uv, float density, float species) {
          vec2 cell = floor(uv);
          float roll = fieldHash(cell + 12.1);
          vec2 local = fract(uv) - .5 - (vec2(roll, fieldHash(cell - 7.3)) - .5) * .54;
          float turn = roll * 6.28;
          local = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * local;
          local *= species < .5 ? vec2(1.52, .72) : vec2(1., 1.13);
          float radius = mix(.11, .25, fieldHash(cell + 4.8));
          float rim = species < .5 ? radius * (.86 + .14 * cos(local.y * 62.))
                                   : radius * (.80 + .20 * cos((species > 1.5 ? 5. : 7.) *
                                                                   atan(local.y, local.x) +
                                                               turn));
          float aa = clamp(fwidth(uv.x) * .55, .012, .18);
          return (1. - smoothstep(rim - aa, rim + aa, length(local))) *
                 smoothstep(roll, roll + .16, density);
        }
      ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
            vec2 p = vMapUv * 3.84615;
            vec2 offset = vec2(landSeed, -landSeed);
            float broad = fieldNoise(p * .19 + offset);
            float pigment =
                .62 * broad + .26 * fieldNoise(p * .53 + offset) + .12 * fieldNoise(p * 1.73);
            vec2 uv = p * .096 + vec2(fieldNoise(p * .14), fieldNoise(p * .17 + 21.)) * .19;
            vec3 greens = texture2D(map, uv).rgb;
            vec3 loam = texture2D(earthMap, uv * .93 + offset * .13).rgb;
            float bristle = texture2D(map, uv * 1.91).g;
            float ledge = smoothstep(.19, .81, cover.y + (pigment - .5) * .54);
            float wind = sin(dot(p, vec2(.83, 2.38)) + broad * 8.);
            vec3 duff = texture2D(litterMap, p * .33 + offset * .07).rgb;
            float leafLuma = dot(duff, vec3(.27, .58, .15));

            float moisture = smoothstep(
                .21, .76, .64 * broad + .36 * fieldNoise(p * .057 - offset) + cover.z * .13);

            vec2 brushUV = p * .082 + vec2(broad, pigment) * .077;
            float strokes = texture2D(meadowBrush, brushUV).r - .50;
            float fine =
                texture2D(meadowBrush, mat2(.8, -.6, .6, .8) * brushUV * 1.76 + .31).r - .50;
            float wash = smoothstep(.17, .85,
                                    .58 * fieldNoise(p * vec2(.084, .135) + offset) +
                                        .42 * (1. - sward) - .22 * cover.z);
            vec3 meadowColor =
                vColor.rgb * mix(vec3(.78, .94, .96), vec3(1.16, 1.06, .88), wash) *
                (.98 + .13 * (pigment - .5) + (.14 + .72 * sward) * strokes + .10 * fine);
            vec3 litter =
                mix(vec3(.13, .096, .055), vec3(.20, .18, .105), pigment) * (.63 + 2.45 * leafLuma);
            float understory =
                smoothstep(.37, .91, cover.z * .84 + (1. - sward) * .23 + .19 * pigment);
            vec3 forestColor = mix(meadowColor, mix(meadowColor * vec3(.72, .85, .92), litter, .22),
                                   understory * .78);
            vec3 grassColor = mix(vColor.rgb * (.81 + greens.g * 1.05 + wind * .065 * sandRipples),
                                  forestColor, forestPaint);

            // Use the slope to separate bare rock from ledges where soil can collect.
            vec3 pos = vec3(p.x, groundHeight, -p.y);
            vec3 facet = normalize(cross(dFdx(pos), dFdy(pos)));
            float upward = mix(abs(facet.y), clamp(smoothUp, 0., 1.), .92);
            vec2 bedding = vec2(dot(pos.xz, vec2(.81, .59)),
                                dot(pos.xz, vec2(-.59, .81)) * .45 + groundHeight);
            vec3 grain = texture2D(rockGrainMap, bedding * vec2(.092, .22) + offset * .067).rgb;
            float mineral = fieldNoise(bedding * vec2(.13, .49) + offset) +
                            .35 * dot(grain, vec3(.24, .62, .14));
            float grainLuma = dot(grain, vec3(.24, .62, .14));
            vec3 bedrock = stoneTint * (.51 + .52 * mineral + .22 * pigment + .61 * grainLuma);
            float veins =
                fieldNoise(vec2(bedding.x * 1.21 - groundHeight * .35, bedding.y * .24) + offset);
            float seams =
                smoothstep(.54, .83, veins) * smoothstep(.28, .62, mineral) * (1. - upward);
            bedrock *= 1. - .17 * seams;
            bedrock *=
                mix(vec3(.74, .86, 1.03), vec3(1.23, 1.08, .91), smoothstep(.22, .84, mineral));
            float warmBand = smoothstep(.37, .74,
                                        fieldNoise(bedding * vec2(.063, .18) + offset + 8.) +
                                            .19 * (mineral - .5));
            bedrock = mix(bedrock, vec3(.26, .167, .094) * (.65 + .55 * mineral),
                          warmBand * mountainPaint * .74);
            float cap = smoothstep(.70, .96, upward) * smoothstep(.35, .73, broad + .12 * mineral) *
                        smoothstep(1.8, 3.6, groundHeight) * capAmount;
            bedrock = mix(bedrock, capTint * (.74 + .32 * mineral), cap);

            float soil = smoothstep(.25, .84, soilPocket + (pigment - .5) * .36) *
                         smoothstep(.64, .92, mix(smoothUp, upward, .16));
            vec3 shelfGrass = mix(meadowColor * .72, meadowColor,
                                  smoothstep(.29, .67, soilPocket + .19 * (pigment - .5)));
            bedrock = mix(bedrock, shelfGrass, soil * .96);

            vec2 grid = pos.xz * .5 / villageGrid;
            vec4 way = texture2D(routeMap, clamp(grid, 0., 1.));
            vec2 wear = texture2D(wearMap, clamp(grid, 0., 1.)).rg;
            if (any(lessThan(grid, vec2(0.))) || any(greaterThan(grid, vec2(1.)))) {
              way = vec4(0.);
              wear = vec2(0.);
            }
            float grit = fieldNoise(p * 6.9 + offset);
            float gritPatch = fieldNoise(p * 1.72 + offset * .31);
            float ragged = (gritPatch - .5) * .095 + (grit - .5) * .14;
            float bare = smoothstep(.41, .60, wear.r + ragged);
            float margin = smoothstep(.29, .44, wear.r + ragged);
            float wheelBand = way.r - .65 + (gritPatch - .5) * .04;
            float tracks =
                (1. - smoothstep(.022, .086, abs(wheelBand))) * (1. - smoothstep(.10, .64, way.a));
            float sheltered = smoothstep(.05, .58, shelter);
            float damp = smoothstep(.36, .77,
                                    .48 * moisture + .33 * sheltered +
                                        .29 * smoothstep(-7., -.8, cover.w) + .18 * gritPatch);
            float looseSoil =
                smoothstep(.29, .72, .60 * fieldNoise(p * .64 + offset) + .40 * gritPatch) *
                (1. - .68 * tracks);
            vec3 dust = roadTint * vec3(1.16, 1.08, .89);
            vec3 darkSoil = roadTint * vec3(.46, .43, .39);
            vec3 earthColor = mix(dust, darkSoil, damp) * mix(1., .73, sheltered);

            float soilGrain = dot(loam, vec3(.27, .58, .15));
            earthColor *=
                .85 + .23 * pigment + .20 * soilGrain + (grit - .5) * mix(.035, .15, looseSoil);
            float lip = (1. - smoothstep(.0, .08, abs(abs(wheelBand) - .12))) *
                        (1. - smoothstep(.12, .65, way.a));
            vec3 cartBed = earthColor * (1. - tracks * (.10 + .18 * damp) + .10 * lip);
            vec3 stoneBed = mix(earthColor, stoneTint * (.58 + .38 * pigment), .24 + .42 * wear.g);
            vec3 roadbed = mix(stoneBed, cartBed, smoothstep(.15, .72, way.r));
            diffuseColor.rgb = mix(grassColor, bedrock, ledge);
            vec2 planting = texture2D(gardenMap, grid).rg;
            float crop = all(greaterThanEqual(grid, vec2(0.))) && all(lessThan(grid, vec2(1.)))
                             ? floor(planting.r * 255. + .5)
                             : 0.;
            vec2 plot = fract(pos.xz * .5) * 2. - 1.;
            if (planting.g < .5) plot = plot.yx;
            float plotEdge = max(abs(plot.x), abs(plot.y)) + .09 * (gritPatch - .5);
            float cultivated = (1. - smoothstep(.77, .93, plotEdge)) *
                               (1. - smoothstep(.09, .44, max(wear.r, wear.g)));
            float sown =
                crop == 1.
                    ? cultivated * (1. - smoothstep(.34, .72, abs(plot.y - .13 * sin(3. * plot.x))))
                    : 0.;
            float petals = max(bloom, 1.35 * sown) *
                           (1. - smoothstep(.08, .40, max(wear.r, wear.g))) *
                           (1. - ledge * (1. - soil)) * smoothstep(.62, .85, upward) *
                           (1. - smoothstep(-1.20, -.58, cover.w));
            if (petals > .005) {
              vec2 scatter = mat2(.91, .415, -.415, .91) * p + offset;
              scatter += .16 * vec2(fieldNoise(p * 1.37), fieldNoise(p * .95));
              float bed = clamp(petals * (.42 + 1.26 * fieldNoise(scatter * 1.86)), 0., 1.);
              float family = fieldNoise(p * .036 + offset + 37.);
              float species = family < .43 ? 0. : family > .71 ? 2. : 1.;
              float heads = petalMarks(scatter * 2.9, bed, species);
              float buds =
                  petalMarks(mat2(.74, -.67, .67, .74) * scatter * 4.2 + 7.2, bed * .89, species);
              float cluster = petalMarks(scatter * 4.7 - 11., smoothstep(.66, .98, bed), species);
              vec3 ink = species < .5    ? vec3(.49, .32, .59)
                         : species > 1.5 ? vec3(.79, .60, .26)
                                         : vec3(.82, .76, .55);
              diffuseColor.rgb *= mix(vec3(1.), vec3(.82, .92, .88), bed * .62);
              diffuseColor.rgb = mix(diffuseColor.rgb, ink * (.82 + .24 * pigment),
                                     min(.93, heads * .92 + buds * .76 + cluster * .82) *
                                         smoothstep(.01, .23, petals));
            }
            if (crop >= 2.) {
              float row = cos(12.566 * (plot.y + .035 * sin(plot.x * 3.)));
              vec3 loamColor = mix(vec3(.143, .084, .050), vec3(.29, .185, .104),
                                   .48 + .26 * row + .22 * (gritPatch - .5));
              ${region === 'winter' ? 'loamColor=mix(loamColor,grassColor,.52+.17*row);' : ''}
              diffuseColor.rgb = mix(diffuseColor.rgb, loamColor * (.83 + .27 * grit), cultivated);
            }
          `,
        )
        .replace(
          '#include <color_fragment>',
          `

            float sandPatch = smoothstep(.12, .69, sandDeposit + (pigment - .5) * .39);
            float bankLine = cover.w + (pigment - .5) * .76;
            float shore = sandPatch * smoothstep(-.40 - 2.85 * sandDeposit,
                                                 -.14 - 1.70 * sandDeposit, bankLine);
            float shingle =
                smoothstep(.10, .71, -sandDeposit) *
                smoothstep(-.30 + 1.85 * sandDeposit, -.06 + .98 * sandDeposit, bankLine);
            shore *= smoothstep(.62, .91, upward);
            shingle *= smoothstep(.54, .88, upward);

            float wetSand = smoothstep(-.38, -.06, cover.w + (bristle - .2) * .26);
            float grains = dot(texture2D(earthMap, p * .57).rgb, vec3(.28, .57, .15));
            vec3 sand = mix(roadTint * vec3(1.62, 1.43, 1.12), vec3(.59, .46, .29), .45) *
                        (.82 + .36 * grains + .14 * pigment);
            float wrack = smoothstep(
                .62, .86, fieldNoise(vec2(broad * 4. + bankLine * 2.1, p.x * .39 + p.y * .21)));
            sand *= mix(vec3(1.), vec3(.58, .64, .68), wetSand) * (.99 - .09 * wrack);
            float waterline = cover.w + (pigment - .5) * .56 + (grit - .5) * .18;
            float wetBank = smoothstep(-.43, .24, waterline);
            vec3 substrate = mix(loam * .63, bedrock, ledge);
            float bedGrain =
                dot(texture2D(rockGrainMap, p * .84 + offset * .13).rgb, vec3(.25, .6, .15));
            vec3 silt = mix(vec3(.16, .125, .083), stoneTint, .32 + .4 * pigment);
            vec3 coarseBed = silt * (.58 + 2.1 * bedGrain + .36 * grit);
            float gravelPocket = smoothstep(.40, .73, pigment + .23 * grit);
            substrate =
                mix(substrate, coarseBed, smoothstep(-.28, .50, waterline + .30 * gravelPocket));
            diffuseColor.rgb = mix(diffuseColor.rgb, substrate, wetBank);
            diffuseColor.rgb = mix(diffuseColor.rgb, sand, shore);
            if (shingle > .001) {
              vec2 gravel = mat2(.87, .49, -.49, .87) * p * 3.8 + vec2(pigment, broad) * .72;
              vec2 tile = floor(gravel);
              float roll = fieldHash(tile + 18.);
              vec2 chip = fract(gravel) - .5 - (vec2(roll, fieldHash(tile + 9.)) - .5) * .47;
              chip.y += chip.x * (roll - .5);
              float d = length(chip * vec2(.92, 1.31));
              float stone = 1. - smoothstep(.11, .30 + .14 * roll, d);
              vec3 gravelBed = stoneTint * vec3(.80, .85, .91) * (.69 + .39 * pigment);
              gravelBed *= 1. + stone * (roll - .20) * .43 -
                           .11 * (1. - smoothstep(.26, .44, d)) * (1. - stone);
              diffuseColor.rgb = mix(diffuseColor.rgb, gravelBed * mix(1., .70, wetSand), shingle);
            }
            ${
              region !== 'lava'
                ? `
                  float submerged = smoothstep(.10, .72, cover.w);
                  float bedLight = dot(diffuseColor.rgb, vec3(.26, .56, .18));
                  diffuseColor.rgb = mix(diffuseColor.rgb, bedLight * vec3(.60, .99, 1.04),
                                         submerged * (.48 - .27 * shore));
                `
                : ''
            }
            float dry = 1. - smoothstep(-.44, .02, cover.w);
            diffuseColor.rgb =
                mix(diffuseColor.rgb, mix(grassColor, earthColor, .20), margin * dry);
            float faintPath =
                smoothstep(.15, .54, way.b) * (1. - smoothstep(.22, .50, max(way.g, way.r)));
            vec3 wornTurf = mix(grassColor, earthColor, .48);
            diffuseColor.rgb =
                mix(diffuseColor.rgb, mix(roadbed, wornTurf, .52 * faintPath), bare * dry);
            ${
              region === 'lava'
                ? `
                  float bakedRim = smoothstep(-2.1, -.12, cover.w + (pigment - .5) * .43);
                  float ashLight = dot(diffuseColor.rgb, vec3(.26, .56, .18));
                  vec3 ash = ashLight * mix(vec3(.61, .78, 1.08), vec3(.87, .93, 1.16), pigment);
                  diffuseColor.rgb = mix(diffuseColor.rgb, ash, .86) * (1. - bakedRim * .38);
                  diffuseColor.rgb += vec3(.082, .009, .007) * pow(bakedRim, 5.) * (.58 + .42 * grit);
                `
                : ''
            }
          `,
        )
        .replace(
          '#include <normal_fragment_begin>',
          `
            #include <normal_fragment_begin>
            vec3 rockNormal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
            normal = normalize(
                mix(normal, rockNormal,
                    ledge * (1. - soil) * (1. - margin) * (1. - shore) * mix(.28, .04, upward)));
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
            #include <roughnessmap_fragment>
            roughnessFactor = mix(roughnessFactor, .43, shore * wetSand);
            roughnessFactor = mix(roughnessFactor, mix(.84, .97, looseSoil), bare * dry);
          `,
        );
  };

  const sources = [meadow, brush, earth, litter, rockGrain];
  let atlas: THREE.WebGLRenderTarget | undefined;
  const groundMap = { value: null as THREE.Texture | null };
  const groundUV = { value: new THREE.Vector4() };

  function tintFromGround(plant: THREE.MeshStandardMaterial, part: 'scrub' | 'grass' = 'scrub') {
    const compile = plant.onBeforeCompile;
    const key = plant.customProgramCacheKey();
    plant.onBeforeCompile = (shader, renderer) => {
      compile.call(plant, shader, renderer);
      shader.uniforms.plantGroundMap = groundMap;
      shader.uniforms.plantGroundUV = groundUV;
      const grass = part === 'grass';

      shader.vertexShader =
        'uniform sampler2D plantGroundMap; uniform vec4 plantGroundUV;\n' +
        shader.vertexShader
          .replace(
            '#include <beginnormal_vertex>',
            `
              #include <beginnormal_vertex>
              objectNormal = normalize(mix(objectNormal, vec3(0., 1., 0.), ${grass ? '.67' : '.42'}));
            `,
          )
          .replace(
            '#include <begin_vertex>',
            `
              #include <begin_vertex>
              vec2 sampleXZ = (instanceMatrix * vec4(${grass ? 'bladeRoot.x,0.,bladeRoot.z' : 'position'}, 1.)).xz;
              vec2 uvGround = sampleXZ * plantGroundUV.xy + plantGroundUV.zw;
              vec3 plantInk = vColor.rgb;
              if (plantGroundUV.x > 0.) {
                vec3 bedInk = textureLod(plantGroundMap, uvGround, 1.5).rgb;
                ${
                  grass
                    ? `
                      float tip = smoothstep(.04, .91, bladeRoot.y);
                      vec3 fieldInk = textureLod(plantGroundMap,
                                                 (instanceMatrix * vec4(position, 1.)).xz * plantGroundUV.xy +
                                                     plantGroundUV.zw,
                                                 1.)
                                          .rgb;
                      float petal = smoothstep(.07, .22, length(fieldInk - bedInk));
                      vColor.rgb =
                          mix(bedInk * color.rgb, mix(plantInk * vec3(1.15, 1.09, 1.), fieldInk, petal * .65),
                              .08 + .63 * tip);
                    `
                    : `
                      float outerLeaf = smoothstep(.32, 1.12, length(position.xz));
                      float crown = smoothstep(.02, .63, position.y);
                      float shade = clamp(dot(plantInk, vec3(.27, .57, .16)) * 2.6 + .50, .55, 1.05);
                      vColor.rgb =
                          mix(plantInk, bedInk * shade, (.16 + .52 * (1. - crown)) * (.64 + .36 * outerLeaf));
                    `
                }
              }
            `,
          );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        `
          #include <normal_fragment_begin>
          #ifdef DOUBLE_SIDED
          normal *= faceDirection;
          #endif
        `,
      );
    };

    plant.customProgramCacheKey = () => key + '/ground-pigment/' + part;
  }

  function prepare(
    renderer: THREE.WebGLRenderer,
    geometry: THREE.BufferGeometry,
    atlasWidth: number,
    atlasHeight: number,
  ) {
    if (atlas || !sources.every((map) => map.image?.width)) return;
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    const span = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const density = Math.min(
      22,
      Math.min(4096, renderer.capabilities.maxTextureSize) / Math.max(atlasWidth, atlasHeight),
    );

    atlas = new THREE.WebGLRenderTarget(
      Math.ceil(atlasWidth * density),
      Math.ceil(atlasHeight * density),
      {
        colorSpace: THREE.SRGBColorSpace,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        anisotropy,
        depthBuffer: false,
      },
    );

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(
      -span.x / 2,
      span.x / 2,
      span.z / 2,
      -span.z / 2,
      0.1,
      span.y + 3,
    );

    camera.position.set(center.x, bounds.max.y + 1, center.z);
    camera.up.set(0, 0, -1);
    camera.lookAt(center.x, bounds.min.y, center.z);

    // Store roughness in the alpha channel so the terrain only needs one lookup for both.
    const ink = material.clone();
    ink.defines = { ...ink.defines, USE_UV1: '' };
    ink.toneMapped = false;

    ink.onBeforeCompile = (shader, gl) => {
      material.onBeforeCompile(shader, gl);
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\ngl_Position.xy = (uv1 * 2. - 1.) * gl_Position.w;',
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'gl_FragColor = vec4(diffuseColor.rgb, roughnessFactor);',
      );
    };

    scene.add(new THREE.Mesh(geometry, ink));
    const previous = renderer.getRenderTarget();
    const pendingShadow = renderer.shadowMap.needsUpdate;

    try {
      renderer.setRenderTarget(atlas);
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.shadowMap.needsUpdate = pendingShadow;
      ink.dispose();
    }

    atlas.texture.channel = 1;
    groundMap.value = atlas.texture;
    groundUV.value.set(
      1 / atlasWidth,
      -1 / atlasHeight,
      0.5 - center.x / atlasWidth,
      0.5 + center.z / atlasHeight,
    );

    // Switch to the baked map. Rain, flooding and fire still change while the battle runs.
    material.map = atlas.texture;
    material.vertexColors = false;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.pathWear = { value: wearMap };
      shader.uniforms.trackMap = { value: routes };
      shader.uniforms.detailGrain = { value: rockGrain };
      shader.uniforms.turfGrain = { value: brush };
      shader.uniforms.hasMeadow = { value: hasMeadow };
      shader.uniforms.realmSize = conditions.size;
      shader.uniforms.burnMap = conditions.mask;
      shader.uniforms.rainGround = conditions.weather;
      shader.uniforms.rainBand = conditions.rainBand;
      shader.uniforms.floodLevel = conditions.flood;
      shader.uniforms.wetSeed = { value: (level.landscapeSeed ?? 0) % 173 };

      shader.vertexShader =
        `
          attribute vec4 coverage;
          attribute float hillSoil, turfDensity;
          varying float rockFace, stoneHeight, groundUp, sward;
          varying vec3 pathGround;
        ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
            #include <begin_vertex>
            rockFace = coverage.y * (1. - hillSoil);
            pathGround = vec3(position.xz, coverage.w);
            stoneHeight = position.y;
            groundUp = normal.y;
            sward = turfDensity;
          `,
        );

      shader.fragmentShader =
        `
          varying float rockFace, stoneHeight, groundUp, sward;
          varying vec3 pathGround;
          uniform sampler2D pathWear, trackMap, detailGrain, turfGrain, burnMap;
          uniform vec2 realmSize;
          uniform vec3 rainGround;
          uniform float wetSeed, floodLevel, hasMeadow;

          float chipHash(vec2 cell) {
            vec3 h = fract(cell.xyx * vec3(.1031, .11369, .13787));
            h += dot(h, h.yzx + 19.19);
            return fract((h.x + h.y) * h.z);
          }

          float wetNoise(vec2 p) {
            vec2 cell = floor(p), f = fract(p);
            f = f * f * (3. - 2. * f);
            return mix(mix(chipHash(cell), chipHash(cell + vec2(1., 0.)), f.x),
                       mix(chipHash(cell + vec2(0., 1.)), chipHash(cell + 1.), f.x), f.y);
          }
          ${rainBand}
          ${rainShader}
        ` +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `
              #include <map_fragment>
              vec2 grainUV = vec2(dot(pathGround.xy, vec2(.81, .59)),
                                  dot(pathGround.xy, vec2(-.59, .81)) + .72 * stoneHeight);
              float grain = dot(texture2D(detailGrain, grainUV * .58).rgb, vec3(.26, .60, .14));
              diffuseColor.rgb *= 1. + (smoothstep(.035, .42, grain) - .5) * (.06 + .17 * rockFace) *
                                           (1. - smoothstep(18., 44., vViewPosition.z));

              vec2 pathUV = pathGround.xy / realmSize;
              bool onMap = all(greaterThanEqual(pathUV, vec2(0.))) && all(lessThan(pathUV, vec2(1.)));
              float tread = onMap ? texture2D(pathWear, pathUV).r : 0.;
              vec4 way = onMap ? texture2D(trackMap, pathUV) : vec4(0.);
              float cartway = smoothstep(.11, .32, way.r) * (1. - smoothstep(.16, .63, way.a));
              float rut = 1. - smoothstep(.025, .12, abs(way.r - .65));
              float relief =
                  -.048 * tread + cartway * (.036 * smoothstep(.72, .93, way.r) - .052 * rut);
              float turf = hasMeadow * (1. - smoothstep(.13, .48, tread)) *
                           (1. - smoothstep(.19, .62, rockFace)) *
                           (1. - smoothstep(-2.3, -.75, pathGround.z)) *
                           (1. - smoothstep(11., 32., vViewPosition.z));

              vec2 turfUV = pathGround.xy * .30 + wetSeed * .022;
              vec2 turfDx = dFdx(turfUV), turfDy = dFdy(turfUV);
              if (turf > .001) {
                float blade = textureGrad(turfGrain, turfUV, turfDx, turfDy).r - .50;
                diffuseColor.rgb *= 1. + blade * turf * (.12 + .21 * sward);
                relief += blade * turf * (.009 + .012 * sward);
              }
              vec2 gravel = mat2(.91, .415, -.415, .91) * pathGround.xy * 4.8;
              float pixel = max(fwidth(gravel.x), fwidth(gravel.y));
              if (tread > .56 && pathGround.z < -.40) {
                vec2 cell = floor(gravel);
                float roll = chipHash(cell);
                vec2 chip = fract(gravel) - .5 - .50 * (vec2(roll, chipHash(cell + 13.)) - .5);
                chip.y += chip.x * (roll - .5) * .82;
                chip *= vec2(.86, 1.29);
                float outline = max(max(abs(chip.x), abs(chip.y)), dot(abs(chip), vec2(.71)));
                float looseSoil = smoothstep(.84, .97, sampledDiffuseColor.a);
                float size = (.07 + .15 * chipHash(cell + 27.)) * mix(.76, 1.13, looseSoil);
                float fleck = 1. - smoothstep(size - pixel * .45, size + pixel * .45, outline);
                float cluster = mix(.76, .42, looseSoil);
                float exposed = fleck * smoothstep(cluster, cluster + .13, roll) *
                                (1. - smoothstep(.32, .96, pixel));
                diffuseColor.rgb *= 1. + exposed * mix(-.23, .19, chipHash(cell + 9.));
              }

              float mud = 0., pool = 0.;
              vec3 ripples = vec3(0.);
              vec2 groundXY = pathGround.xy;
              vec2 rainPoint = groundXY * 2.4;
              float rainFootprint = max(length(dFdx(rainPoint)), length(dFdy(rainPoint)));
              float wetness = 0., flood = 0.;
              if (onMap) {
                vec2 brokenEdge =
                    vec2(chipHash(floor(groundXY * 17.)), chipHash(floor(groundXY * 17.) + 63.)) - .5;
                float cinder = texture2D(burnMap, (groundXY + .19 * brokenEdge) / realmSize).r;
                vec2 water = texture2D(burnMap, pathUV).ba;
                wetness = water.x;
                flood = smoothstep(.20, .90, water.y) * floodLevel;
                float ash = smoothstep(.14, .65, cinder) * smoothstep(-.03, .16, -pathGround.z);
                vec3 charcoal =
                    mix(vec3(.026, .019, .016), vec3(.087, .065, .050), smoothstep(.16, .58, grain));
                diffuseColor.rgb = mix(diffuseColor.rgb, charcoal, ash * .94);
              }
              if (wetness > .015 || flood > .015) {
                float dryBank = 1. - smoothstep(-.68, -.08, pathGround.z);
                vec2 p = mat2(.84, .54, -.54, .84) * groundXY + vec2(wetSeed, -wetSeed * .73);
                float drainage = wetNoise(p * .19);
                vec2 warped = p + 1.16 * vec2(wetNoise(p * .77 + 19.), wetNoise(p * .68 - 31.));
                float hollow = .61 * wetNoise(warped * vec2(.90, 1.46)) + .28 * drainage +
                               .11 * wetNoise(p * 3.1);
                float slope = smoothstep(.954, .997, groundUp);
                float waterline = mix(.12, .405, smoothstep(.12, .87, wetness)) + .35 * flood;
                float depth = waterline - hollow + .095 * cartway * rut + .043 * tread -
                              .27 * (1. - slope) - .12 * rockFace;
                float rimWidth = clamp(pixel * .13, .014, .085);
                pool =
                    smoothstep(0., rimWidth, depth) * dryBank * smoothstep(.10, .28, wetness + flood);
                float dampPatch = smoothstep(-.22, .04, depth);
                mud = max(wetness, .88 * flood) * dryBank * (.19 + .37 * tread + .44 * dampPatch);
                diffuseColor.rgb *= mix(vec3(1.), vec3(.67, .61, .55), mud);
                if (pool > .001) {
                  float localRain = rainGround.y * rainCoverage(groundXY);
                  if (localRain > .001)
                    ripples = rainRipples(rainPoint, rainFootprint, rainGround.z, localRain);
                  float silt = wetNoise(p * 1.8);
                  vec3 puddle = diffuseColor.rgb * mix(.66, .90, silt) + vec3(.022, .035, .039);
                  puddle = mix(puddle, vec3(.12, .119, .090), flood * .48);
                  puddle -= diffuseColor.rgb * .12 * (1. - smoothstep(.012, .058, depth));
                  puddle += vec3(.059, .078, .077) * ripples.z;
                  diffuseColor.rgb = mix(diffuseColor.rgb, puddle, pool * .86);
                }
              }
            `,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `
              #include <roughnessmap_fragment>
              roughnessFactor = mix(sampledDiffuseColor.a, .78, mud);
              roughnessFactor = mix(roughnessFactor, .62 + .15 * abs(ripples.z), pool);
            `,
          )
          .replace(
            '#include <normal_fragment_begin>',
            `
              #include <normal_fragment_begin>
              vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
              normal = normalize(mix(normal, normalize(cross(sx, sy)), .18 * rockFace));
              vec3 rx = cross(sy, normal), ry = cross(normal, sx);
              float det = dot(sx, rx);
              normal = normalize(max(abs(det), 1.e-8) * normal -
                                 sign(det) * (dFdx(relief) * rx + dFdy(relief) * ry));
              vec3 waterUp = mat3(viewMatrix) * normalize(vec3(.17 * ripples.x, 1., .17 * ripples.y));
              normal = normalize(mix(normal, waterUp, pool * .52));
            `,
          );
    };

    material.needsUpdate = true;
    sources.splice(0).forEach((map) => {
      if (map !== rockGrain && map !== brush) map.dispose();
    });
    sources.push(rockGrain, brush);
  }

  return {
    material,
    prepare,
    tintFromGround,
    dispose() {
      atlas?.dispose();
      material.dispose();
      sources.forEach((map) => map.dispose());
    },
  };
}
